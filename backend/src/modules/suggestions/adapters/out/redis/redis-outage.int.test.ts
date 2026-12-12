import type { StartedRedisContainer } from '@testcontainers/redis';
import type { Redis } from 'ioredis';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { systemClock, TenantId } from '../../../../shared/kernel/index.js';
import { createRedisClient } from '../../../../shared/platform/redis.js';
import type { SuggestionCacheKey } from '../../../application/ports/suggestion-cache.js';
import { unwrap } from '../../../domain/testing.js';
import { RedisGenerationLock } from './redis-generation-lock.js';
import { RedisSuggestionCache } from './redis-suggestion-cache.js';
import { RedisUsageQuota } from './redis-usage-quota.js';
import { makeSet } from './testing/helpers.js';
import { setContainerPaused, startRedis, waitUntilReady } from './testing/redis-container.js';

// No container needed: a closed port is the "Redis is down" case. The fail-fast contract of the
// ports is what makes the use case's fail-open usable, so it is asserted here with real ioredis.
const key: SuggestionCacheKey = {
  tenantId: 'acme',
  promptVersion: 'v1',
  configVersion: 'cfg-1',
  occasion: { kind: 'birthday' },
  relationship: { kind: 'friend' },
  locale: 'en',
};
const tenantId = unwrap(TenantId.create('acme'));

// Generous against the 200 ms command timeout, but far below "hangs".
const FAST_MS = 1000;

let redis: Redis;
beforeAll(() => {
  redis = createRedisClient({ REDIS_URL: 'redis://127.0.0.1:1' });
});
afterAll(() => {
  redis.disconnect();
});

describe('Redis adapters with Redis down', () => {
  it.each([
    ['cache.get', (r: Redis) => new RedisSuggestionCache(r).get(key)],
    ['cache.set', (r: Redis) => new RedisSuggestionCache(r).set(key, makeSet('One', 'Two'))],
    [
      'quota.tryConsume',
      (r: Redis) => new RedisUsageQuota(r, systemClock).tryConsume(tenantId, 10),
    ],
    [
      'quota.release',
      (r: Redis) => new RedisUsageQuota(r, systemClock).release(tenantId, '2026-12'),
    ],
    ['lock.acquire', (r: Redis) => new RedisGenerationLock(r).acquire(key, 10_000)],
    [
      'lock.release',
      (r: Redis) => new RedisGenerationLock(r).release({ name: 'lock:x', token: 't' }),
    ],
  ])('%s rejects fast instead of hanging', async (_name, call) => {
    const start = performance.now();
    await expect(call(redis)).rejects.toThrow();
    expect(performance.now() - start).toBeLessThan(FAST_MS);
  });
});

describe('Redis adapters with a hung Redis (connected but unresponsive)', () => {
  let container: StartedRedisContainer;
  let hungRedis: Redis;
  beforeAll(async () => {
    container = await startRedis();
    hungRedis = createRedisClient({ REDIS_URL: container.getConnectionUrl() });
    await waitUntilReady(hungRedis);
    setContainerPaused(container, true);
  }, 120_000);
  afterAll(async () => {
    // Guards: unassigned when beforeAll failed (e.g. no Docker), which must not hide that error.
    const started = container as StartedRedisContainer | undefined;
    if (started) setContainerPaused(started, false);
    (hungRedis as Redis | undefined)?.disconnect();
    await started?.stop();
  });

  it.each([
    ['cache.get', (r: Redis) => new RedisSuggestionCache(r).get(key)],
    [
      'quota.tryConsume',
      (r: Redis) => new RedisUsageQuota(r, systemClock).tryConsume(tenantId, 10),
    ],
  ])('%s is cut off by commandTimeout instead of waiting for the server', async (_name, call) => {
    const start = performance.now();
    await expect(call(hungRedis)).rejects.toThrow(/timed out/i);
    expect(performance.now() - start).toBeLessThan(FAST_MS);
  });
});
