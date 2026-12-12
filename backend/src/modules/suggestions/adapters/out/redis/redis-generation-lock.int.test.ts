import type { StartedRedisContainer } from '@testcontainers/redis';
import type { Redis } from 'ioredis';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createRedisClient } from '../../../../shared/platform/redis.js';
import type { SuggestionCacheKey } from '../../../application/ports/suggestion-cache.js';
import { RedisGenerationLock } from './redis-generation-lock.js';
import { startRedis, waitUntilReady } from './testing/redis-container.js';

// Needs Docker (Testcontainers) but not the Firebase emulators.
let container: StartedRedisContainer;
let redisA: Redis;
let redisB: Redis;
let lockA: RedisGenerationLock;
let lockB: RedisGenerationLock;

const keyFor = (tenantId: string): SuggestionCacheKey => ({
  tenantId,
  promptVersion: 'v1',
  configVersion: 'cfg-1',
  occasion: { kind: 'birthday' },
  relationship: { kind: 'friend' },
  locale: 'en',
});
const must = <T>(value: T | undefined): T => {
  if (value === undefined) throw new Error('expected a lock handle');
  return value;
};
let counter = 0;
const freshKey = (): SuggestionCacheKey => keyFor(`lock-t-${String(++counter)}`);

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

describe('RedisGenerationLock (real Redis)', () => {
  it('grants the lock to one replica only, until it is released', async () => {
    const key = freshKey();
    const first = await lockA.acquire(key, 10_000);
    expect(first).toBeDefined();
    expect(await lockB.acquire(key, 10_000)).toBeUndefined();
    await lockA.release(must(first));
    expect(await lockB.acquire(key, 10_000)).toBeDefined();
  });

  it('locks per key: another key is independent', async () => {
    expect(await lockA.acquire(freshKey(), 10_000)).toBeDefined();
    expect(await lockB.acquire(freshKey(), 10_000)).toBeDefined();
  });

  it('expires by itself after the TTL (a crashed holder cannot block forever)', async () => {
    const key = freshKey();
    await lockA.acquire(key, 100);
    await new Promise((resolve) => setTimeout(resolve, 200));
    expect(await lockB.acquire(key, 10_000)).toBeDefined();
  });

  it('a stale token cannot delete the new holder lock (compare-and-delete)', async () => {
    const key = freshKey();
    const stale = await lockA.acquire(key, 100);
    await new Promise((resolve) => setTimeout(resolve, 200)); // TTL expired under a slow holder
    const current = await lockB.acquire(key, 10_000);
    expect(current).toBeDefined();
    await lockA.release(must(stale)); // the slow holder finally finishes
    expect(await lockA.acquire(key, 10_000)).toBeUndefined(); // B still owns it
    await lockB.release(must(current));
    expect(await lockA.acquire(key, 10_000)).toBeDefined();
  });

  it('keeps working after Redis flushed its script cache (EVALSHA falls back to EVAL)', async () => {
    const handle = await lockA.acquire(freshKey(), 10_000);
    await redisA.script('FLUSH');
    await lockA.release(must(handle));
    expect(await redisA.get(must(handle).name)).toBeNull();
  });

  it('keeps user text out of the Redis key name', async () => {
    const key: SuggestionCacheKey = {
      ...freshKey(),
      occasion: { kind: 'other', label: 'SECRET-LABEL' },
    };
    const handle = await lockA.acquire(key, 10_000);
    expect(must(handle).name).toMatch(/^lock:sugg:lock-t-\d+:v1:cfg-1:[0-9a-f]{64}$/);
    expect(must(handle).name).not.toContain('SECRET');
  });
});
