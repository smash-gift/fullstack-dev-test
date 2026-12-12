import type { StartedRedisContainer } from '@testcontainers/redis';
import type { Redis } from 'ioredis';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createRedisClient } from '../../shared/platform/redis.js';
import { RedisGenerationLock } from '../adapters/out/redis/redis-generation-lock.js';
import { RedisSuggestionCache } from '../adapters/out/redis/redis-suggestion-cache.js';
import { RedisUsageQuota } from '../adapters/out/redis/redis-usage-quota.js';
import { startRedis, waitUntilReady } from '../adapters/out/redis/testing/redis-container.js';
import { unwrap } from '../domain/testing.js';
import type { LockTuning } from './cross-replica-guard.js';
import { SuggestMessages } from './suggest-messages.js';
import {
  DEFAULT_SET,
  FALLBACK_SET,
  FakeClock,
  FakeFallback,
  FakeGenerator,
  FakeHistory,
  RecordingEvents,
  SequentialIdGenerator,
  flushAsync,
  makeInput,
} from './testing/fakes.js';

// Needs Docker (Testcontainers) but not the Firebase emulators. Lives next to the use case: an
// outbound adapter test may not import use cases (adapters-out-only-ports).
let container: StartedRedisContainer;
let redisA: Redis;
let redisB: Redis;
let lockA: RedisGenerationLock;
let lockB: RedisGenerationLock;

beforeAll(async () => {
  container = await startRedis();
  const config = { REDIS_URL: container.getConnectionUrl() };
  // Two clients stand for two backend replicas sharing one Redis.
  redisA = createRedisClient(config);
  redisB = createRedisClient(config);
  await Promise.all([waitUntilReady(redisA), waitUntilReady(redisB)]);
  lockA = new RedisGenerationLock(redisA);
  lockB = new RedisGenerationLock(redisB);
}, 120_000);

afterAll(async () => {
  (redisA as Redis | undefined)?.disconnect();
  (redisB as Redis | undefined)?.disconnect();
  await (container as StartedRedisContainer | undefined)?.stop();
});

describe('SuggestMessages x RedisGenerationLock: two replicas, one Redis', () => {
  let generator: FakeGenerator;
  let events: RecordingEvents;
  const clock = new FakeClock();

  // Own instance = own single-flight map, as in two replicas.
  const replica = (
    redis: Redis,
    lock: RedisGenerationLock,
    tuning: Partial<LockTuning> = { pollIntervalMs: 50, maxWaitMs: 5_000 },
    model: FakeGenerator = generator,
  ) =>
    new SuggestMessages({
      generator: model,
      cache: new RedisSuggestionCache(redis),
      quota: new RedisUsageQuota(redis, clock),
      history: new FakeHistory(),
      fallback: new FakeFallback(FALLBACK_SET),
      defaultFallback: new FakeFallback(DEFAULT_SET),
      events,
      clock,
      ids: new SequentialIdGenerator(),
      lock,
      lockTuning: tuning,
    });

  beforeEach(async () => {
    generator = new FakeGenerator();
    events = new RecordingEvents();
    await redisA.flushall();
  });

  it('runs one generator call for the same key requested on both replicas at once', async () => {
    const a = replica(redisA, lockA);
    const b = replica(redisB, lockB);
    generator.hold(); // a slow model: the loser has to wait for the winner
    const pending = [a.execute(makeInput()), b.execute(makeInput())];
    await new Promise((resolve) => setTimeout(resolve, 300));
    expect(generator.calls).toHaveLength(1);
    generator.release();
    const results = (await Promise.all(pending)).map((r) => unwrap(r));
    await flushAsync();

    expect(generator.calls).toHaveLength(1);
    expect(results.map((r) => r.source).sort()).toEqual(['cache', 'llm']);
    expect(results[0]?.suggestions.map((s) => s.text)).toEqual(
      results[1]?.suggestions.map((s) => s.text),
    );
    // The loser consumed no quota: one unit for the one model call.
    expect(await redisA.get('quota:acme:2026-12')).toBe('1');
    // The winner released: nothing is left holding the lock name.
    expect(await redisA.keys('lock:*')).toEqual([]);
    expect(events.failures).toEqual([]);
  });

  it('works with the default wait settings too', async () => {
    const a = replica(redisA, lockA, {});
    const b = replica(redisB, lockB, {});
    generator.hold();
    const pending = [a.execute(makeInput()), b.execute(makeInput())];
    await new Promise((resolve) => setTimeout(resolve, 500));
    generator.release();
    const results = (await Promise.all(pending)).map((r) => unwrap(r));
    expect(generator.calls).toHaveLength(1);
    expect(results.map((r) => r.source).sort()).toEqual(['cache', 'llm']);
  });

  it('lets the loser take over at once when the holder fell back without caching', async () => {
    const failing = new FakeGenerator();
    failing.failWith('timeout');
    failing.hold();
    const a = replica(redisA, lockA, undefined, failing);
    const b = replica(redisB, lockB); // healthy model
    const first = a.execute(makeInput());
    await new Promise((resolve) => setTimeout(resolve, 150)); // A holds the lock, model pending
    const second = b.execute(makeInput());
    await new Promise((resolve) => setTimeout(resolve, 200)); // B waits
    expect(generator.calls).toHaveLength(0);
    failing.release();
    const [fromA, fromB] = [unwrap(await first), unwrap(await second)];
    await flushAsync();

    expect(fromA.source).toBe('fallback');
    expect(fromB.source).toBe('llm');
    expect(failing.calls).toHaveLength(1);
    expect(generator.calls).toHaveLength(1);
    // A's unit went back (fallback), B's stays: one unit for the one real model call.
    expect(await redisA.get('quota:acme:2026-12')).toBe('1');
    expect(await redisA.keys('lock:*')).toEqual([]);
  });
});
