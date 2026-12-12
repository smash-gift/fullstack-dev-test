import { beforeEach, describe, expect, it } from 'vitest';
import { unwrap, unwrapErr } from '../domain/testing.js';
import { SuggestMessages } from './suggest-messages.js';
import { toCacheKey } from './suggest-messages-mapper.js';
import {
  CACHED_SET,
  DEFAULT_SET,
  FALLBACK_SET,
  FakeCache,
  FakeClock,
  FakeFallback,
  FakeGenerator,
  FakeHistory,
  FakeLock,
  FakeQuota,
  RecordingEvents,
  SequentialIdGenerator,
  flushAsync,
  makeInput,
} from './testing/fakes.js';

let generator: FakeGenerator;
let cache: FakeCache;
let quota: FakeQuota;
let lock: FakeLock;
let events: RecordingEvents;
let fallback: FakeFallback;
let defaultFallback: FakeFallback;
let useCase: SuggestMessages;
let clock: FakeClock;
const BASE_TUNING = {
  pollIntervalMs: 200,
  maxWaitMs: 3000,
  requestBudgetMs: 10_000,
  minGenerationMs: 6000,
};
// Sleeps never wait: each one is recorded and may run a hook, so a test decides what happens
// "while the loser waits" (the winner fills the cache) without timers.
let sleeps: number[];
let onSleep: ((n: number) => void) | undefined;

const key = () => toCacheKey(makeInput(), generator.promptVersion);
const seedCache = () => cache.store.set(FakeCache.keyOf(key()), CACHED_SET);

// Sleeping moves the fake clock, like real waiting would: the request budget is measured on it.
const build = (tuning: Partial<typeof BASE_TUNING> = {}) =>
  new SuggestMessages({
    generator,
    cache,
    quota,
    history: new FakeHistory(),
    fallback,
    defaultFallback,
    events,
    clock,
    ids: new SequentialIdGenerator(),
    lock,
    lockTuning: {
      ...BASE_TUNING,
      ...tuning,
      sleep: (ms) => {
        sleeps.push(ms);
        clock.advance(ms);
        onSleep?.(sleeps.length);
        return Promise.resolve();
      },
    },
  });

beforeEach(() => {
  generator = new FakeGenerator();
  cache = new FakeCache();
  quota = new FakeQuota();
  lock = new FakeLock();
  events = new RecordingEvents();
  fallback = new FakeFallback(FALLBACK_SET);
  defaultFallback = new FakeFallback(DEFAULT_SET);
  sleeps = [];
  onSleep = undefined;
  clock = new FakeClock();
  useCase = build();
});

describe('generation lock: winner', () => {
  it('acquires with the cache key and the 10 s TTL, generates once and releases its own handle', async () => {
    const out = unwrap(await useCase.execute(makeInput()));
    expect(out.source).toBe('llm');
    expect(lock.acquired).toEqual([key()]);
    expect(lock.ttls).toEqual([10_000]);
    expect(generator.calls).toHaveLength(1);
    expect(lock.released).toEqual([{ name: 'lock', token: 'token-1' }]);
  });

  it('takes the lock BEFORE consuming quota, so a loser never consumes any', async () => {
    let quotaCallsAtAcquire = -1;
    lock.onAcquire = () => {
      quotaCallsAtAcquire = quota.calls;
    };
    unwrap(await useCase.execute(makeInput()));
    expect(quotaCallsAtAcquire).toBe(0);
    expect(quota.calls).toBe(1);
  });

  it('skips the lock entirely on a plain cache hit', async () => {
    seedCache();
    expect(unwrap(await useCase.execute(makeInput())).source).toBe('cache');
    expect(lock.acquired).toHaveLength(0);
  });

  it('serves a cache entry that appeared while it was acquiring, without quota or model', async () => {
    // Double-checked locking: the previous holder may have just filled the cache.
    lock.onAcquire = seedCache;
    const out = unwrap(await useCase.execute(makeInput()));
    expect(out.source).toBe('cache');
    expect(quota.calls).toBe(0);
    expect(generator.calls).toHaveLength(0);
    expect(lock.released).toHaveLength(1);
  });

  it('releases the lock even when the fallback path rejects', async () => {
    generator.failWith('timeout');
    fallback.throwWith = new Error('boom');
    defaultFallback.throwWith = new Error('catalog drift');
    await expect(useCase.execute(makeInput())).rejects.toThrow('catalog drift');
    expect(lock.released).toHaveLength(1);
  });

  it('releases the lock on a quota denial and returns the same QUOTA_EXCEEDED', async () => {
    quota.decision = { allowed: false, retryAfterSeconds: 60 };
    const err = unwrapErr(await useCase.execute(makeInput()));
    expect(err).toEqual({ code: 'QUOTA_EXCEEDED', retryAfterSeconds: 60 });
    expect(lock.released).toHaveLength(1);
  });

  it('shares the leader quota denial with same-replica followers: one lock, one quota call', async () => {
    quota.decision = { allowed: false, retryAfterSeconds: 60 };
    const results = await Promise.all(
      Array.from({ length: 4 }, () => useCase.execute(makeInput())),
    );
    for (const r of results) expect(unwrapErr(r).code).toBe('QUOTA_EXCEEDED');
    expect(lock.acquired).toHaveLength(1);
    expect(quota.calls).toBe(1);
    expect(events.quotaExceededCount).toBe(4);
  });

  it('keeps the fallback quota release ticket semantics under the lock', async () => {
    generator.failWith('timeout');
    const out = unwrap(await useCase.execute(makeInput()));
    expect(out.source).toBe('fallback');
    expect(quota.releasedTickets).toEqual(['ticket-1']);
    expect(lock.released).toHaveLength(1);
  });
});

describe('generation lock: loser', () => {
  beforeEach(() => {
    lock.held = true;
  });

  it('answers from the cache once the holder fills it: no quota, no tokens, no model, no release', async () => {
    onSleep = (n) => {
      if (n === 2) seedCache();
    };
    const out = unwrap(await useCase.execute(makeInput()));
    expect(out.source).toBe('cache');
    expect(sleeps).toEqual([200, 200]);
    expect(quota.calls).toBe(0);
    expect(generator.calls).toHaveLength(0);
    expect(lock.released).toHaveLength(0);
    await flushAsync();
  });

  it('gives up after maxWaitMs and generates anyway, without a lock to release', async () => {
    const out = unwrap(await useCase.execute(makeInput()));
    expect(out.source).toBe('llm');
    expect(sleeps).toHaveLength(15); // 3000 / 200
    expect(quota.calls).toBe(1);
    expect(generator.calls).toHaveLength(1);
    expect(lock.acquired).toHaveLength(16); // first try + one retry after each poll
    expect(lock.released).toHaveLength(0);
  });

  it('uses a final cache read after the wait, so a fill during the last sleep is not lost', async () => {
    onSleep = (n) => {
      if (n === 15) seedCache();
    };
    expect(unwrap(await useCase.execute(makeInput())).source).toBe('cache');
    expect(generator.calls).toHaveLength(0);
  });

  it('stops waiting and generates when the cache read fails while polling, reporting it once', async () => {
    onSleep = () => {
      cache.failGet = true;
    };
    const out = unwrap(await useCase.execute(makeInput()));
    expect(out.source).toBe('llm');
    expect(sleeps).toHaveLength(1);
    // Not read again inside the normal path: one failure, one metric.
    expect(events.failures.filter((f) => f.dependency === 'cache')).toHaveLength(1);
  });

  it('takes over right after the holder released without a cache entry (leader fell back)', async () => {
    onSleep = (n) => {
      if (n === 1) lock.held = false; // the holder fell back: it released and wrote nothing
    };
    const out = unwrap(await useCase.execute(makeInput()));
    expect(out.source).toBe('llm');
    expect(sleeps).toEqual([200]); // not the whole 3 s
    expect(generator.calls).toHaveLength(1);
    expect(quota.calls).toBe(1);
    expect(lock.released).toHaveLength(1);
  });

  it('gets the QUOTA_EXCEEDED promptly when it takes over and the quota is exhausted', async () => {
    quota.decision = { allowed: false, retryAfterSeconds: 60 };
    onSleep = (n) => {
      if (n === 1) lock.held = false;
    };
    const err = unwrapErr(await useCase.execute(makeInput()));
    expect(err).toEqual({ code: 'QUOTA_EXCEEDED', retryAfterSeconds: 60 });
    expect(sleeps).toHaveLength(1);
    expect(quota.calls).toBe(1);
    expect(generator.calls).toHaveLength(0);
  });

  it('hands the model only the budget left after waiting', async () => {
    onSleep = (n) => {
      if (n === 5) lock.held = false;
    };
    unwrap(await useCase.execute(makeInput()));
    expect(generator.optionsSeen[0]?.signal).toBeDefined();
    expect(generator.optionsSeen[0]?.signal?.aborted).toBe(false);
  });

  it('gives no budget signal when it never waited', async () => {
    lock.held = false;
    unwrap(await useCase.execute(makeInput()));
    expect(generator.optionsSeen[0]?.signal).toBeUndefined();
  });

  it('serves the fallback, without model or quota, when the wait left too little budget', async () => {
    // 9 s of waiting leaves 1 s of the 10 s request budget: not enough for a model call.
    useCase = build({ maxWaitMs: 9000, pollIntervalMs: 1000 });
    const out = unwrap(await useCase.execute(makeInput()));
    expect(out.source).toBe('fallback');
    expect(generator.calls).toHaveLength(0);
    expect(quota.calls).toBe(0);
    expect(events.fallbacks).toEqual(['timeout']);
  });

  it('also gives the lock back when a takeover finds too little budget left', async () => {
    useCase = build({ maxWaitMs: 9000, pollIntervalMs: 1000 });
    onSleep = (n) => {
      if (n === 9) lock.held = false;
    };
    const out = unwrap(await useCase.execute(makeInput()));
    expect(out.source).toBe('fallback');
    expect(generator.calls).toHaveLength(0);
    expect(lock.released).toHaveLength(1);
  });

  it('shares one wait among same-replica followers', async () => {
    onSleep = (n) => {
      if (n === 1) seedCache();
    };
    const results = await Promise.all(
      Array.from({ length: 4 }, () => useCase.execute(makeInput())),
    );
    expect(results.map((r) => unwrap(r).source)).toEqual(['cache', 'cache', 'cache', 'cache']);
    expect(lock.acquired).toHaveLength(1);
    expect(sleeps).toHaveLength(1);
  });
});

describe('generation lock: Redis trouble (fail-open)', () => {
  it('proceeds without a lock when acquire rejects, and reports it', async () => {
    lock.failAcquire = true;
    const out = unwrap(await useCase.execute(makeInput()));
    expect(out.source).toBe('llm');
    expect(events.failures).toEqual([
      { dependency: 'lock', operation: 'acquire', errorName: 'Error' },
    ]);
    expect(lock.released).toHaveLength(0);
    expect(quota.calls).toBe(1);
    expect(cache.gets).toHaveLength(1); // already read once: no second read, no second metric
  });

  it('reports a failed release but still answers', async () => {
    lock.failRelease = true;
    const out = unwrap(await useCase.execute(makeInput()));
    expect(out.source).toBe('llm');
    expect(events.failures).toEqual([
      { dependency: 'lock', operation: 'release', errorName: 'Error' },
    ]);
  });
});

describe('generation lock: regenerate', () => {
  it('stays outside the lock: no acquire, no release, own quota unit and model call', async () => {
    lock.held = true; // would block a locked path
    const out = unwrap(await useCase.execute(makeInput({ regenerate: true })));
    expect(out.source).toBe('llm');
    expect(lock.acquired).toHaveLength(0);
    expect(sleeps).toHaveLength(0);
    expect(quota.calls).toBe(1);
  });
});
