import type { StartedRedisContainer } from '@testcontainers/redis';
import type { Redis } from 'ioredis';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { SuggestMessages } from '../modules/suggestions/index.js';
import {
  RedisSuggestionCache,
  RedisUsageQuota,
} from '../modules/suggestions/adapters/out/redis/index.js';
import {
  DEFAULT_SET,
  FakeFallback,
  FakeGenerator,
  FakeHistory,
  FakeIdGenerator,
  RecordingEvents,
  makeInput,
} from '../modules/suggestions/application/testing/fakes.js';
import {
  startRedis,
  waitUntilReady,
} from '../modules/suggestions/adapters/out/redis/testing/redis-container.js';
import { systemClock } from '../modules/shared/kernel/index.js';
import { createRedisClient } from '../modules/shared/platform/redis.js';

// Definition of done of task 6.2: with Redis down, suggestions are still served, and quickly.
// Real Redis adapters + the real use case; only the model and history are fakes.
const FAST_MS = 3000;

function wire(redis: Redis) {
  const generator = new FakeGenerator();
  const events = new RecordingEvents();
  const useCase = new SuggestMessages({
    generator,
    cache: new RedisSuggestionCache(redis),
    quota: new RedisUsageQuota(redis, systemClock),
    history: new FakeHistory(),
    fallback: new FakeFallback(),
    defaultFallback: new FakeFallback(DEFAULT_SET),
    events,
    clock: systemClock,
    ids: new FakeIdGenerator(),
  });
  return { generator, events, useCase };
}

describe('SuggestMessages with the real Redis adapters', () => {
  describe('Redis never reachable', () => {
    let redis: Redis;
    beforeAll(() => {
      redis = createRedisClient({ REDIS_URL: 'redis://127.0.0.1:1' });
    });
    afterAll(() => {
      redis.disconnect();
    });

    it('serves an LLM result and reports cache and quota failures', async () => {
      const { useCase, generator, events } = wire(redis);
      const start = performance.now();
      const result = await useCase.execute(makeInput());
      expect(performance.now() - start).toBeLessThan(FAST_MS);
      expect(result.ok && result.value.source).toBe('llm');
      expect(generator.calls).toHaveLength(1);
      expect(events.failures.map((f) => f.dependency)).toEqual(
        expect.arrayContaining(['cache', 'quota']),
      );
    });
  });

  describe('Redis dies while connected', () => {
    let container: StartedRedisContainer;
    let redis: Redis;
    beforeAll(async () => {
      container = await startRedis();
      redis = createRedisClient({ REDIS_URL: container.getConnectionUrl() });
      await waitUntilReady(redis);
    }, 120_000);
    afterAll(async () => {
      // Guards: unassigned when beforeAll failed (e.g. no Docker), which must not hide that error.
      (redis as Redis | undefined)?.disconnect();
      await (container as StartedRedisContainer | undefined)?.stop().catch(() => undefined);
    });

    it('caches while healthy, then keeps serving quickly after the container stops', async () => {
      const { useCase, generator } = wire(redis);
      const first = await useCase.execute(makeInput());
      expect(first.ok && first.value.source).toBe('llm');
      const second = await useCase.execute(makeInput());
      expect(second.ok && second.value.source).toBe('cache');

      await container.stop();
      const start = performance.now();
      const afterOutage = await useCase.execute(makeInput({ regenerate: true }));
      expect(performance.now() - start).toBeLessThan(FAST_MS);
      expect(afterOutage.ok && afterOutage.value.source).toBe('llm');
      expect(generator.calls).toHaveLength(2);
    }, 60_000);
  });
});
