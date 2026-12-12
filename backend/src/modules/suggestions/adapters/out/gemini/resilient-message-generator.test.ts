import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { err, ok } from '../../../../shared/kernel/index.js';
import type { Result } from '../../../../shared/kernel/index.js';
import type {
  GenerateOptions,
  GeneratedMessages,
  GenerationFailure,
  GenerationFailureReason,
  GenerationRequest,
  MessageGenerator,
} from '../../../application/ports/message-generator.js';
import { GiftMessage, SuggestionSet } from '../../../domain/index.js';
import { unwrap } from '../../../domain/testing.js';
import { contractRequest, runMessageGeneratorContract } from '../llm/message-generator.contract.js';
import { ResilientMessageGenerator } from './resilient-message-generator.js';
import type { CircuitStateName, ResilienceConfig } from './resilient-message-generator.js';

type Outcome = Result<GeneratedMessages, GenerationFailure>;
type Step = (signal: AbortSignal | undefined) => Promise<Outcome>;

const SUCCESS: Outcome = ok({
  messages: unwrap(
    SuggestionSet.create([
      unwrap(GiftMessage.create('First message')),
      unwrap(GiftMessage.create('Second message')),
    ]),
  ),
  usage: { inputTokens: 120, outputTokens: 45 },
});

// Inner generator whose answers are scripted per attempt; records the signals it was given.
// `hold()` keeps every call pending until `release()` (bulkhead tests).
class ScriptedGenerator implements MessageGenerator {
  promptVersion = 'v1';
  readonly calls: GenerationRequest[] = [];
  readonly signals: (AbortSignal | undefined)[] = [];
  private readonly script: Step[] = [];
  private gate: Promise<void> | undefined;
  private openGate: (() => void) | undefined;

  // `fallbackStep` answers every attempt once the queued steps run out.
  constructor(private readonly fallbackStep: Step = () => Promise.resolve(SUCCESS)) {}

  then(step: Step): this {
    this.script.push(step);
    return this;
  }

  hold(): void {
    this.gate = new Promise<void>((resolve) => {
      this.openGate = resolve;
    });
  }

  release(): void {
    this.openGate?.();
  }

  async generate(request: GenerationRequest, options: GenerateOptions = {}): Promise<Outcome> {
    this.signals.push(options.signal);
    this.calls.push(request);
    if (this.gate !== undefined) await this.gate;
    return (this.script.shift() ?? this.fallbackStep)(options.signal);
  }
}

const fail = (
  reason: GenerationFailureReason,
  extra: Partial<GenerationFailure> = {},
): Promise<Outcome> => Promise.resolve(err({ reason, ...extra }));

// Never settles and ignores the signal: the worst client the deadline has to survive.
const hang = (): Promise<never> => new Promise<never>(() => undefined);

// Backoff of 1 ms keeps the tests that are not about delays fast and deterministic.
const FAST: Partial<ResilienceConfig> = { backoffBaseMs: 1, backoffCapMs: 1 };

const make = (
  inner: ScriptedGenerator,
  config: Partial<ResilienceConfig> = FAST,
  random: () => number = () => 0,
) => {
  const states: CircuitStateName[] = [];
  const generator = new ResilientMessageGenerator({
    inner,
    config,
    random,
    onCircuitStateChange: (s) => states.push(s),
  });
  return { generator, states };
};

const run = (g: ResilientMessageGenerator, options?: GenerateOptions) =>
  g.generate(contractRequest(), options);

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('ResilientMessageGenerator: retry', () => {
  it('delegates the prompt version to the wrapped generator', () => {
    const inner = new ScriptedGenerator();
    inner.promptVersion = 'v42';
    expect(make(inner).generator.promptVersion).toBe('v42');
  });

  it('returns the first success without retrying', async () => {
    const inner = new ScriptedGenerator();
    const result = await run(make(inner).generator);
    expect(result.ok).toBe(true);
    expect(inner.calls).toHaveLength(1);
  });

  it.each(['timeout', 'rate_limited', 'unavailable'] as const)(
    'retries a transient "%s" twice (3 attempts) and reports the last failure',
    async (reason) => {
      const inner = new ScriptedGenerator(() => fail(reason));
      const result = await Promise.all([run(make(inner).generator), vi.runAllTimersAsync()]);
      expect(result[0]).toEqual({ ok: false, error: { reason } });
      expect(inner.calls).toHaveLength(3);
    },
  );

  it('recovers when a retry succeeds', async () => {
    const inner = new ScriptedGenerator().then(() => fail('unavailable'));
    const [result] = await Promise.all([run(make(inner).generator), vi.runAllTimersAsync()]);
    expect(result.ok).toBe(true);
    expect(inner.calls).toHaveLength(2);
  });

  it.each(['safety', 'invalid_output', 'auth', 'unexpected', 'disabled'] as const)(
    'does not retry "%s"',
    async (reason) => {
      const inner = new ScriptedGenerator(() => fail(reason));
      const result = await run(make(inner).generator);
      expect(result).toEqual({ ok: false, error: { reason } });
      expect(inner.calls).toHaveLength(1);
    },
  );

  it('sums the usage billed by every failed attempt when the retries run out', async () => {
    const usage = { inputTokens: 10, outputTokens: 5 };
    const inner = new ScriptedGenerator(() => fail('unavailable', { usage }));
    const [result] = await Promise.all([run(make(inner).generator), vi.runAllTimersAsync()]);
    expect(result).toEqual({
      ok: false,
      error: { reason: 'unavailable', usage: { inputTokens: 30, outputTokens: 15 } },
    });
  });

  it('never rejects: an unknown error inside the policy becomes "unexpected" (usage kept)', async () => {
    const usage = { inputTokens: 4, outputTokens: 2 };
    const inner = new ScriptedGenerator(() => fail('unavailable', { usage }));
    // The jitter source throwing is a bug cockatiel does not classify: the retry sleep blows up.
    const random = (): number => {
      throw new Error('bug');
    };
    const result = await run(make(inner, {}, random).generator);
    expect(result).toEqual({ ok: false, error: { reason: 'unexpected', usage } });
  });

  it('classifies a rejection from the inner generator as "unexpected" without retrying', async () => {
    const inner = new ScriptedGenerator(() => Promise.reject(new Error('boom')));
    const result = await run(make(inner).generator);
    expect(result).toEqual({ ok: false, error: { reason: 'unexpected' } });
    expect(inner.calls).toHaveLength(1);
  });

  describe('backoff', () => {
    const callCountAt = async (inner: ScriptedGenerator, ms: number) => {
      await vi.advanceTimersByTimeAsync(ms);
      return inner.calls.length;
    };

    it('waits at most base * 2^n between attempts (full jitter upper bound)', async () => {
      const inner = new ScriptedGenerator(() => fail('unavailable'));
      const pending = run(make(inner, {}, () => 0.999999).generator);
      expect(await callCountAt(inner, 0)).toBe(1);
      // 1st retry delay: floor(0.999999 * 200) = 199 ms.
      expect(await callCountAt(inner, 198)).toBe(1);
      expect(await callCountAt(inner, 1)).toBe(2);
      // 2nd retry delay: floor(0.999999 * 400) = 399 ms.
      expect(await callCountAt(inner, 398)).toBe(2);
      expect(await callCountAt(inner, 1)).toBe(3);
      await pending;
    });

    it('can retry immediately (full jitter lower bound is 0)', async () => {
      const inner = new ScriptedGenerator(() => fail('unavailable'));
      const pending = run(make(inner, {}, () => 0).generator);
      // Zero-delay timers still need a tick each.
      expect(await callCountAt(inner, 5)).toBe(3);
      await pending;
    });

    it('never waits more than the 2 s cap', async () => {
      const inner = new ScriptedGenerator(() => fail('unavailable'));
      // base 1500: n=1 would be 3000 without the cap.
      const pending = run(
        make(inner, { backoffBaseMs: 1500, backoffCapMs: 2000 }, () => 0.999999).generator,
      );
      await callCountAt(inner, 1498);
      expect(inner.calls).toHaveLength(1);
      expect(await callCountAt(inner, 1)).toBe(2); // 1499 ms: floor(.999999 * 1500)
      await callCountAt(inner, 1998);
      expect(inner.calls).toHaveLength(2);
      expect(await callCountAt(inner, 1)).toBe(3); // 1999 ms: capped at 2000, not 3000
      await pending;
    });
  });

  describe('Retry-After', () => {
    it('waits exactly the provider hint when it fits the remaining deadline', async () => {
      const inner = new ScriptedGenerator().then(() =>
        fail('rate_limited', { retryAfterMs: 1500 }),
      );
      const pending = run(make(inner, {}).generator);
      await vi.advanceTimersByTimeAsync(1499);
      expect(inner.calls).toHaveLength(1);
      await vi.advanceTimersByTimeAsync(1);
      expect(inner.calls).toHaveLength(2);
      expect((await pending).ok).toBe(true);
    });

    it('honours a hint above the 2 s backoff cap when it fits', async () => {
      const inner = new ScriptedGenerator().then(() =>
        fail('rate_limited', { retryAfterMs: 3000 }),
      );
      const pending = run(make(inner, {}).generator);
      await vi.advanceTimersByTimeAsync(2999);
      expect(inner.calls).toHaveLength(1);
      await vi.advanceTimersByTimeAsync(1);
      expect(inner.calls).toHaveLength(2);
      expect((await pending).ok).toBe(true);
    });

    it('stops when the hint fits the deadline but leaves under 1 s for the next attempt', async () => {
      const inner = new ScriptedGenerator(() => fail('rate_limited', { retryAfterMs: 9500 }));
      const result = await run(make(inner, {}).generator);
      expect(result).toEqual({ ok: false, error: { reason: 'rate_limited', retryAfterMs: 9500 } });
      expect(inner.calls).toHaveLength(1);
    });

    it('still retries a hint that leaves exactly the 1 s minimum', async () => {
      const inner = new ScriptedGenerator().then(() =>
        fail('rate_limited', { retryAfterMs: 9000 }),
      );
      const pending = run(make(inner, {}).generator);
      await vi.advanceTimersByTimeAsync(9000);
      expect(inner.calls).toHaveLength(2);
      expect((await pending).ok).toBe(true);
    });

    it('stops retrying when the hint does not fit what is left of the deadline', async () => {
      const inner = new ScriptedGenerator(() => fail('rate_limited', { retryAfterMs: 12_000 }));
      const result = await run(make(inner, {}).generator);
      expect(result).toEqual({
        ok: false,
        error: { reason: 'rate_limited', retryAfterMs: 12_000 },
      });
      expect(inner.calls).toHaveLength(1);
    });

    it('accounts for time already spent: a hint that fit at t=0 may not fit later', async () => {
      // 1st attempt burns 9 s, then asks for 2 s: only 1 s left.
      const inner = new ScriptedGenerator().then(async () => {
        await vi.advanceTimersByTimeAsync(9000);
        return err({ reason: 'rate_limited', retryAfterMs: 2000 } as const);
      });
      const result = await run(make(inner, {}).generator);
      expect(result).toEqual({ ok: false, error: { reason: 'rate_limited', retryAfterMs: 2000 } });
      expect(inner.calls).toHaveLength(1);
    });
  });
});

describe('ResilientMessageGenerator: deadlines', () => {
  it('answers "timeout" at the overall 10 s deadline even when the inner ignores the signal', async () => {
    const inner = new ScriptedGenerator(hang);
    const pending = run(make(inner, {}).generator);
    await vi.advanceTimersByTimeAsync(9999);
    let settled = false;
    void pending.then(() => {
      settled = true;
    });
    await vi.advanceTimersByTimeAsync(0);
    expect(settled).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(await pending).toEqual({ ok: false, error: { reason: 'timeout' } });
  });

  it('keeps the usage of the last failed attempt when the deadline cuts the call short', async () => {
    const usage = { inputTokens: 3, outputTokens: 1 };
    const inner = new ScriptedGenerator(hang).then(() => fail('unavailable', { usage }));
    const pending = run(make(inner, FAST).generator);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(await pending).toEqual({ ok: false, error: { reason: 'timeout', usage } });
  });

  it('aborts the signal handed to the inner after 4 s per attempt, not before', async () => {
    const inner = new ScriptedGenerator(
      (signal) =>
        new Promise((resolve) => {
          signal?.addEventListener('abort', () => {
            resolve(err({ reason: 'timeout' as const }));
          });
        }),
    );
    // Zero jitter: each retry starts right after the previous attempt timed out.
    const pending = run(make(inner, {}, () => 0).generator);
    await vi.advanceTimersByTimeAsync(3999);
    expect(inner.signals[0]?.aborted).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(inner.signals[0]?.aborted).toBe(true);
    await vi.advanceTimersByTimeAsync(10_000);
    // Attempts at 0, 4 and 8 s: the third is still running when the 10 s deadline cuts the call.
    expect(inner.calls).toHaveLength(3);
    expect(inner.signals[1]).not.toBe(inner.signals[0]);
    expect((await pending).ok).toBe(false);
  });

  it('answers "timeout" and aborts the inner when the caller signal aborts mid-flight', async () => {
    const inner = new ScriptedGenerator(hang);
    const controller = new AbortController();
    const pending = run(make(inner, {}).generator, { signal: controller.signal });
    await vi.advanceTimersByTimeAsync(100);
    controller.abort();
    expect(await pending).toEqual({ ok: false, error: { reason: 'timeout' } });
    expect(inner.signals[0]?.aborted).toBe(true);
  });
});

describe('ResilientMessageGenerator: retry sleep vs deadline', () => {
  it('frees the bulkhead slot at the deadline and never calls the provider after it', async () => {
    const inner = new ScriptedGenerator(() => fail('unavailable'));
    // Jitter would ask for ~5 s; only ~1 s of budget is left, so the sleep ends at the deadline.
    const { generator, states } = make(
      inner,
      {
        overallDeadlineMs: 1000,
        backoffBaseMs: 5000,
        backoffCapMs: 5000,
        bulkheadLimit: 1,
        bulkheadQueue: 0,
      },
      () => 0.999999,
    );
    const first = run(generator);
    await vi.advanceTimersByTimeAsync(1000);
    expect(await first).toEqual({ ok: false, error: { reason: 'timeout' } });
    // Let the capped sleep finish: slot free, no extra attempt, no breaker sample.
    await vi.advanceTimersByTimeAsync(1);
    expect(inner.calls).toHaveLength(1);
    const second = run(generator);
    await vi.advanceTimersByTimeAsync(0);
    expect(inner.calls).toHaveLength(2);
    await vi.advanceTimersByTimeAsync(1000);
    expect((await second).ok).toBe(false);
    expect(states).toEqual([]);
  });
});

describe('ResilientMessageGenerator: circuit breaker', () => {
  it('does not count caller aborts: 12 aborted calls leave the circuit closed', async () => {
    const inner = new ScriptedGenerator(
      (signal) =>
        new Promise((resolve) => {
          signal?.addEventListener('abort', () => {
            resolve(err({ reason: 'timeout' as const }));
          });
        }),
    );
    const { generator, states } = make(inner);
    for (let i = 0; i < 12; i += 1) {
      const controller = new AbortController();
      const pending = run(generator, { signal: controller.signal });
      await vi.advanceTimersByTimeAsync(10);
      controller.abort();
      expect(await pending).toEqual({ ok: false, error: { reason: 'timeout' } });
    }
    expect(inner.calls).toHaveLength(12);
    expect(states).toEqual([]);
    expect(generator.circuitState).toBe('closed');
  });

  it('does not reopen the circuit when the half-open probe is cancelled by the caller', async () => {
    const inner = new ScriptedGenerator(() => fail('auth'));
    const { generator, states } = make(inner);
    for (let i = 0; i < 10; i += 1) await run(generator);
    await vi.advanceTimersByTimeAsync(30_000);
    inner.then(
      (signal) =>
        new Promise((resolve) => {
          signal?.addEventListener('abort', () => {
            resolve(err({ reason: 'timeout' as const }));
          });
        }),
    );
    const controller = new AbortController();
    const probe = run(generator, { signal: controller.signal });
    await vi.advanceTimersByTimeAsync(10);
    controller.abort();
    await probe;
    expect(states.slice(0, 2)).toEqual(['open', 'half_open']);
    expect(states.slice(2)).not.toContain('open');
  });

  const failAuth = async (generator: ResilientMessageGenerator, times: number) => {
    for (let i = 0; i < times; i += 1) await run(generator);
  };
  const succeed = async (
    generator: ResilientMessageGenerator,
    inner: ScriptedGenerator,
    n: number,
  ) => {
    const failing = inner.calls.length;
    for (let i = 0; i < n; i += 1) {
      inner.then(() => Promise.resolve(SUCCESS));
      await run(generator);
    }
    return failing;
  };

  it('stays closed below the minimum of 10 calls, even at 100 % failures', async () => {
    const inner = new ScriptedGenerator(() => fail('auth'));
    const { generator, states } = make(inner);
    await failAuth(generator, 9);
    expect(states).toEqual([]);
    await run(generator);
    expect(states).toEqual(['open']);
  });

  it('opens only above 50 % failures and then rejects with circuit_open, without calling the provider', async () => {
    const inner = new ScriptedGenerator();
    const { generator, states } = make(inner);
    // 5 failures + 5 successes = exactly 50 %: still closed.
    for (let i = 0; i < 5; i += 1) {
      inner.then(() => fail('auth'));
      await run(generator);
      await succeed(generator, inner, 1);
    }
    expect(states).toEqual([]);
    inner.then(() => fail('auth')); // 6 of 11
    await run(generator);
    expect(states).toEqual(['open']);
    const calls = inner.calls.length;
    expect(await run(generator)).toEqual({ ok: false, error: { reason: 'circuit_open' } });
    expect(inner.calls).toHaveLength(calls);
    expect(generator.circuitState).toBe('open');
  });

  it('counts outages once per call, after retries (a call that recovers is a success)', async () => {
    const inner = new ScriptedGenerator();
    const { generator, states } = make(inner);
    for (let i = 0; i < 12; i += 1) {
      inner.then(() => fail('unavailable'));
      await Promise.all([run(generator), vi.runAllTimersAsync()]);
    }
    expect(states).toEqual([]);
  });

  it('half-opens after 30 s and closes again on a successful probe', async () => {
    const inner = new ScriptedGenerator(() => fail('auth'));
    const { generator, states } = make(inner);
    await failAuth(generator, 10);
    expect(states).toEqual(['open']);
    await vi.advanceTimersByTimeAsync(29_999);
    expect(await run(generator)).toEqual({ ok: false, error: { reason: 'circuit_open' } });
    await vi.advanceTimersByTimeAsync(1);
    inner.then(() => Promise.resolve(SUCCESS));
    expect((await run(generator)).ok).toBe(true);
    expect(states).toEqual(['open', 'half_open', 'closed']);
  });

  it('re-opens when the half-open probe fails', async () => {
    const inner = new ScriptedGenerator(() => fail('auth'));
    const { generator, states } = make(inner);
    await failAuth(generator, 10);
    await vi.advanceTimersByTimeAsync(30_000);
    await run(generator);
    expect(states).toEqual(['open', 'half_open', 'open']);
    expect(await run(generator)).toEqual({ ok: false, error: { reason: 'circuit_open' } });
  });

  it('does not count safety or invalid_output: the provider is healthy', async () => {
    for (const reason of ['safety', 'invalid_output'] as const) {
      const inner = new ScriptedGenerator(() => fail(reason));
      const { generator, states } = make(inner);
      await failAuth(generator, 30);
      expect(states).toEqual([]);
      expect(inner.calls).toHaveLength(30);
    }
  });

  it('counts auth failures (a revoked key fails every call) without retrying them', async () => {
    const inner = new ScriptedGenerator(() => fail('auth'));
    const { generator, states } = make(inner);
    await failAuth(generator, 10);
    expect(inner.calls).toHaveLength(10);
    expect(states).toEqual(['open']);
  });
});

describe('ResilientMessageGenerator: bulkhead', () => {
  const manyCalls = (generator: ResilientMessageGenerator, n: number) =>
    Array.from({ length: n }, () => run(generator));

  it('runs 10 at once, queues the 11th, and starts it when a slot frees', async () => {
    const inner = new ScriptedGenerator();
    inner.hold();
    const { generator } = make(inner);
    const pending = manyCalls(generator, 11);
    await vi.advanceTimersByTimeAsync(0);
    expect(inner.calls).toHaveLength(10);
    inner.release();
    const results = await Promise.all(pending);
    expect(inner.calls).toHaveLength(11);
    expect(results.every((r) => r.ok)).toBe(true);
  });

  it('rejects beyond 10 running + 20 queued with bulkhead_full, without tripping the breaker', async () => {
    const inner = new ScriptedGenerator();
    inner.hold();
    const { generator, states } = make(inner);
    const pending = manyCalls(generator, 30);
    await vi.advanceTimersByTimeAsync(0);
    expect(inner.calls).toHaveLength(10);
    // 20 overflow calls: far more than the breaker's minimum if they were samples.
    const overflow = await Promise.all(manyCalls(generator, 20));
    for (const r of overflow) expect(r).toEqual({ ok: false, error: { reason: 'bulkhead_full' } });
    expect(inner.calls).toHaveLength(10);
    expect(states).toEqual([]);
    expect(generator.circuitState).toBe('closed');
    inner.release();
    const results = await Promise.all(pending);
    expect(results.every((r) => r.ok)).toBe(true);
    expect(inner.calls).toHaveLength(30);
  });

  it('counts time spent queued against the overall deadline', async () => {
    const inner = new ScriptedGenerator();
    inner.hold();
    const { generator } = make(inner, {});
    const pending = manyCalls(generator, 11);
    await vi.advanceTimersByTimeAsync(10_000);
    const results = await Promise.all(pending);
    expect(results[10]).toEqual({ ok: false, error: { reason: 'timeout' } });
    expect(inner.calls).toHaveLength(10);
  });
});

runMessageGeneratorContract('ResilientMessageGenerator over a scripted generator', () => {
  // The contract runs on real timers (it awaits plain promises); retries use a 1 ms backoff.
  vi.useRealTimers();
  let next: Step = () => Promise.resolve(SUCCESS);
  const inner = new ScriptedGenerator((signal) =>
    signal?.aborted === true ? fail('timeout') : next(signal),
  );
  return {
    generator: new ResilientMessageGenerator({ inner, config: FAST }),
    arrangeSuccess: () => {
      next = () => Promise.resolve(SUCCESS);
    },
    arrangeFailure: () => {
      next = () => fail('unavailable');
    },
  };
});
