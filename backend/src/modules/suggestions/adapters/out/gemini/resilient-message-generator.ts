// Resilience decorator for any MessageGenerator (task 6.1): overall deadline, bulkhead, circuit
// breaker, retry and per-attempt timeout from cockatiel. Provider-agnostic on purpose: it only
// speaks the port, so the composition root wraps whichever adapter LLM_PROVIDER selects.
//
// Order, outermost first:
//   deadline(10 s) -> bulkhead(10, queue 20) -> breaker -> retry(2) -> timeout(4 s) -> inner
// - Deadline outermost: it also bounds the time spent queued in the bulkhead and every retry
//   delay, so single-flight followers never wait longer than 10 s.
// - Bulkhead outside the breaker: a rejection (queue full) never reaches the breaker, so local
//   overload cannot be mistaken for provider failure; and while the circuit is open the calls
//   fail fast, holding a slot for microseconds only.
// - Breaker outside retry: it samples one outcome per call (after retries), not per attempt, so a
//   call that recovers on its second attempt counts as a success.
// - Timeout innermost: cockatiel owns the per-attempt deadline and hands the AbortSignal to the
//   SDK; the adapter's own timer is only a backstop and must be longer (see ATTEMPT_BACKSTOP_MS).
//
// The inner generator reports failures as Err values, cockatiel reasons about thrown errors. The
// bridge is GenerationFailureError: thrown inside the policy for failures the policies must see,
// turned back into Err at the boundary.
import {
  BrokenCircuitError,
  BulkheadRejectedError,
  CircuitState,
  CountBreaker,
  ExponentialBackoff,
  TaskCancelledError,
  TimeoutStrategy,
  bulkhead,
  circuitBreaker,
  noJitterGenerator,
  handleWhen,
  retry,
  timeout,
} from 'cockatiel';
import type { GeneratorFn, IBackoff, IBackoffFactory, IRetryBackoffContext } from 'cockatiel';
import { err } from '../../../../shared/kernel/index.js';
import type { Result } from '../../../../shared/kernel/index.js';
import {
  countsTowardBreaker,
  isTransientFailure,
} from '../../../application/ports/message-generator.js';
import type {
  GenerateOptions,
  GeneratedMessages,
  GenerationFailure,
  GenerationRequest,
  MessageGenerator,
  TokenUsage,
} from '../../../application/ports/message-generator.js';

export const RESILIENCE_DEFAULTS = {
  overallDeadlineMs: 10_000,
  attemptTimeoutMs: 4_000,
  maxRetries: 2,
  backoffBaseMs: 200,
  backoffCapMs: 2_000,
  bulkheadLimit: 10,
  bulkheadQueue: 20,
  breakerThreshold: 0.5,
  breakerWindow: 20,
  breakerMinimumCalls: 10,
  breakerHalfOpenAfterMs: 30_000,
} as const;

export type ResilienceConfig = { -readonly [K in keyof typeof RESILIENCE_DEFAULTS]: number };

// The adapter's own per-attempt timer, kept above cockatiel's so cockatiel's abort wins and the
// attempt ends as 'timeout' through the signal; the adapter's timer only catches a client that
// ignores the signal.
export const attemptBackstopMs = (attemptTimeoutMs: number): number => attemptTimeoutMs + 1_000;

// A Retry-After hint is honoured only if, after waiting it out, at least this much of the overall
// deadline is left. Without it a hint that ends 50 ms before the deadline buys an attempt that
// cannot finish (a Gemini call takes seconds), only to bill a request nobody will read.
export const MIN_ATTEMPT_BUDGET_MS = 1_000;

export type CircuitStateName = 'closed' | 'open' | 'half_open' | 'isolated';

const STATE_NAMES: Readonly<Record<CircuitState, CircuitStateName>> = {
  [CircuitState.Closed]: 'closed',
  [CircuitState.Open]: 'open',
  [CircuitState.HalfOpen]: 'half_open',
  [CircuitState.Isolated]: 'isolated',
};

export interface ResilientMessageGeneratorOptions {
  readonly inner: MessageGenerator;
  readonly config?: Partial<ResilienceConfig>;
  // Metrics hook (`circuit_state`). Receives the state name only: no request data, no messages.
  readonly onCircuitStateChange?: (state: CircuitStateName) => void;
  // Random source for the backoff jitter, in [0, 1). Test seam; defaults to Math.random.
  readonly random?: () => number;
}

// Carries the port-level failure through cockatiel, which only understands thrown errors.
class GenerationFailureError extends Error {
  constructor(readonly failure: GenerationFailure) {
    super(`generation failed: ${failure.reason}`);
    this.name = 'GenerationFailureError';
  }
}

// The call was cut short from outside (caller abort or the overall deadline), not by the
// provider. Deliberately NOT a GenerationFailureError: the breaker's and retry's predicates do not
// handle it, so it is neither retried nor sampled (a hung-up caller says nothing about health).
class CallAbandonedError extends Error {
  constructor() {
    super('call abandoned');
    this.name = 'CallAbandonedError';
  }
}

const isFailureError = (e: unknown): e is GenerationFailureError =>
  e instanceof GenerationFailureError;

type BackoffContext = IRetryBackoffContext<unknown>;

// Exponential backoff with full jitter ([0, min(cap, base * 2^n)]) unless the provider said when
// to retry: then that hint is the delay (the retry predicate already checked it fits). Every delay
// is capped to what is left of the overall deadline: cockatiel's sleep cannot be aborted, so an
// uncapped delay would keep the bulkhead slot long after the caller got its answer.
class RetryAfterBackoff implements IBackoffFactory<BackoffContext> {
  constructor(
    private readonly baseMs: number,
    private readonly capMs: number,
    private readonly random: () => number,
    private readonly remainingMs: () => number,
  ) {}

  next(context: BackoffContext): IBackoff<BackoffContext> {
    // Documented no-jitter generator plus our own full jitter, so tests can inject the random.
    const fullJitter: GeneratorFn<number> = (state, options) => {
      const [delay, nextState] = noJitterGenerator(state, options);
      return [Math.floor(this.random() * delay), nextState];
    };
    const inner = new ExponentialBackoff({
      generator: fullJitter,
      initialDelay: this.baseMs,
      maxDelay: this.capMs,
    }).next();
    return this.wrap(inner, context);
  }

  private wrap(inner: IBackoff<unknown>, context: BackoffContext): IBackoff<BackoffContext> {
    const hint =
      'error' in context.result && isFailureError(context.result.error)
        ? context.result.error.failure.retryAfterMs
        : undefined;
    return {
      duration: Math.max(0, Math.min(hint ?? inner.duration, this.remainingMs())),
      next: (nextContext) => this.wrap(inner.next(nextContext), nextContext),
    };
  }
}

/**
 * One instance per process: breaker and bulkhead hold the shared state, so building one per
 * request would make both useless. The composition root creates it once (task 6.6 wires metrics).
 */
export class ResilientMessageGenerator implements MessageGenerator {
  readonly promptVersion: string;
  private readonly config: ResilienceConfig;
  private readonly inner: MessageGenerator;
  private readonly deadline;
  private readonly bulkhead;
  private readonly breaker;
  private readonly attemptTimeout;
  private readonly random: () => number;

  constructor(options: ResilientMessageGeneratorOptions) {
    this.inner = options.inner;
    this.random = options.random ?? Math.random;
    this.promptVersion = options.inner.promptVersion;
    this.config = { ...RESILIENCE_DEFAULTS, ...options.config };
    const c = this.config;
    // Aggressive: the caller gets 'timeout' at the deadline even if something below ignores the
    // signal; the abort still propagates so the abandoned call stops.
    this.deadline = timeout(c.overallDeadlineMs, TimeoutStrategy.Aggressive);
    this.bulkhead = bulkhead(c.bulkheadLimit, c.bulkheadQueue);
    // Counts what the port says counts (outages, throttling, timeouts, auth). Content outcomes
    // never arrive here as errors, and BulkheadRejectedError / BrokenCircuitError / cancellation
    // are not GenerationFailureError, so they are not samples.
    this.breaker = circuitBreaker(
      handleWhen((e) => isFailureError(e) && countsTowardBreaker(e.failure.reason)),
      {
        // Opens when MORE than 50 % of the last 20 calls failed (cockatiel's comparison is
        // strict), once at least 10 calls were seen.
        breaker: new CountBreaker({
          threshold: c.breakerThreshold,
          size: c.breakerWindow,
          minimumNumberOfCalls: c.breakerMinimumCalls,
        }),
        halfOpenAfter: c.breakerHalfOpenAfterMs,
      },
    );
    this.attemptTimeout = timeout(c.attemptTimeoutMs, TimeoutStrategy.Cooperative);
    const notify = options.onCircuitStateChange;
    if (notify !== undefined) {
      this.breaker.onStateChange((state) => {
        notify(STATE_NAMES[state]);
      });
    }
  }

  get circuitState(): CircuitStateName {
    return STATE_NAMES[this.breaker.state];
  }

  async generate(
    request: GenerationRequest,
    options: GenerateOptions = {},
  ): Promise<Result<GeneratedMessages, GenerationFailure>> {
    // Port contract: an already-aborted call is a timeout and never reaches the provider.
    if (options.signal?.aborted === true) return err({ reason: 'timeout' });

    const deadlineAt = Date.now() + this.config.overallDeadlineMs;
    // Tokens billed by failed attempts, summed: a call that ends in failure reports the whole
    // cost, not just the last attempt's. A later success reports its own usage only (the use case
    // has no field for earlier waste), so those failed attempts are the one thing not accounted.
    const ledger: { billed?: TokenUsage } = {};
    const bill = (usage: TokenUsage | undefined): void => {
      if (usage === undefined) return;
      ledger.billed = {
        inputTokens: (ledger.billed?.inputTokens ?? 0) + usage.inputTokens,
        outputTokens: (ledger.billed?.outputTokens ?? 0) + usage.outputTokens,
      };
    };
    const withBilled = (failure: GenerationFailure): GenerationFailure =>
      ledger.billed === undefined ? failure : { ...failure, usage: ledger.billed };
    const remainingMs = (): number => deadlineAt - Date.now();

    // Retry holds no shared state, so it is built per call: its predicate and backoff need this
    // call's deadline.
    const retryPolicy = retry(
      handleWhen((e) => {
        if (!isFailureError(e) || !isTransientFailure(e.failure.reason)) return false;
        const hint = e.failure.retryAfterMs;
        return hint === undefined || hint + MIN_ATTEMPT_BUDGET_MS <= remainingMs();
      }),
      {
        maxAttempts: this.config.maxRetries,
        backoff: new RetryAfterBackoff(
          this.config.backoffBaseMs,
          this.config.backoffCapMs,
          this.random,
          remainingMs,
        ),
      },
    );

    // `callSignal` aborts for the caller or the overall deadline; `attemptSignal` also for the
    // per-attempt timeout. Only the latter is the provider's fault.
    const attempt = async (
      callSignal: AbortSignal,
      attemptSignal: AbortSignal,
    ): Promise<Result<GeneratedMessages, GenerationFailure>> => {
      // Reached after a retry sleep that ran to the deadline: do not call the provider.
      const abandoned = (): boolean => callSignal.aborted;
      if (abandoned() || remainingMs() <= 0) throw new CallAbandonedError();
      let outcome: Result<GeneratedMessages, GenerationFailure>;
      try {
        outcome = await this.inner.generate(request, { signal: attemptSignal });
      } catch {
        // A rejection breaks the port contract; classify it like the use case does.
        throw new GenerationFailureError({ reason: 'unexpected' });
      }
      if (!outcome.ok) bill(outcome.error.usage);
      // The inner's 'timeout' after a caller/deadline abort is not an outage: never a sample.
      if (abandoned()) throw new CallAbandonedError();
      if (outcome.ok) return outcome;
      // Only failures that say something about provider health travel as errors. Content
      // outcomes (safety, invalid_output) and 'disabled' come back as values: no retry, and the
      // breaker records them as healthy calls.
      if (countsTowardBreaker(outcome.error.reason))
        throw new GenerationFailureError(outcome.error);
      return outcome;
    };

    try {
      const outcome = await this.deadline.execute(
        ({ signal }) =>
          this.bulkhead.execute(
            ({ signal: s1 }) =>
              this.breaker.execute(
                ({ signal: s2 }) =>
                  retryPolicy.execute(
                    ({ signal: s3 }) =>
                      this.attemptTimeout.execute((_ctx, s4) => attempt(s3, s4), s3),
                    s2,
                  ),
                s1,
              ),
            signal,
          ),
        options.signal,
      );
      return outcome.ok ? outcome : err(withBilled(outcome.error));
    } catch (e) {
      return err(withBilled(this.toFailure(e)));
    }
  }

  private toFailure(e: unknown): GenerationFailure {
    if (isFailureError(e)) return e.failure;
    if (e instanceof BrokenCircuitError) return { reason: 'circuit_open' };
    if (e instanceof BulkheadRejectedError) return { reason: 'bulkhead_full' };
    if (e instanceof TaskCancelledError || e instanceof CallAbandonedError) {
      return { reason: 'timeout' };
    }
    // Neither ours nor cockatiel's: a bug. The port never rejects, so it surfaces as 'unexpected'
    // (the use case logs and serves the fallback).
    return { reason: 'unexpected' };
  }
}
