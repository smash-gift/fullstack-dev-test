import type { StartedRedisContainer } from '@testcontainers/redis';
import type { Redis } from 'ioredis';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createRedisClient } from '../../../../shared/platform/redis.js';
import type { SuggestionCacheKey } from '../../../application/ports/suggestion-cache.js';
import { makeSet } from './testing/helpers.js';
import { buildSuggestionCacheKey } from './cache-key.js';
import { RedisSuggestionCache } from './redis-suggestion-cache.js';
import { runSuggestionCacheContract } from './suggestion-cache.contract.js';
import { startRedis, waitUntilReady } from './testing/redis-container.js';

// Needs Docker (Testcontainers) but not the Firebase emulators.
let container: StartedRedisContainer;
let redis: Redis;
let cache: RedisSuggestionCache;

const key: SuggestionCacheKey = {
  tenantId: 'acme',
  promptVersion: 'v1',
  configVersion: 'cfg-1',
  occasion: { kind: 'birthday' },
  relationship: { kind: 'friend' },
  locale: 'en',
};

beforeAll(async () => {
  container = await startRedis();
  redis = createRedisClient({ REDIS_URL: container.getConnectionUrl() });
  await waitUntilReady(redis);
  cache = new RedisSuggestionCache(redis);
}, 120_000);

afterAll(async () => {
  // Guards: when beforeAll failed (e.g. no Docker) these are unassigned, and a TypeError here
  // would bury the clear "need Docker" message.
  (redis as Redis | undefined)?.disconnect();
  await (container as StartedRedisContainer | undefined)?.stop();
});

runSuggestionCacheContract('RedisSuggestionCache x real Redis', () => cache);

describe('RedisSuggestionCache (real Redis)', () => {
  it('misses on an unknown key', async () => {
    expect(await cache.get({ ...key, tenantId: 'nobody' })).toBeUndefined();
  });

  it('round-trips a suggestion set', async () => {
    const set = makeSet('Happy birthday!', 'Many happy returns');
    await cache.set(key, set);
    const back = await cache.get(key);
    expect(back?.equals(set)).toBe(true);
  });

  it('stores the entry with a 1 hour TTL', async () => {
    const own = { ...key, tenantId: 'ttl-tenant' };
    await cache.set(own, makeSet('One', 'Two'));
    const ttl = await redis.ttl(buildSuggestionCacheKey(own));
    expect(ttl).toBeGreaterThan(3590);
    expect(ttl).toBeLessThanOrEqual(3600);
  });

  it('does not serve one tenant, locale or label the entry of another', async () => {
    await cache.set(key, makeSet('Acme one', 'Acme two'));
    expect(await cache.get({ ...key, tenantId: 'globex' })).toBeUndefined();
    expect(await cache.get({ ...key, locale: 'pt-BR' })).toBeUndefined();
    expect(
      await cache.get({ ...key, occasion: { kind: 'other', label: 'promotion' } }),
    ).toBeUndefined();
  });

  it('keeps user label text out of the stored key name', async () => {
    const labelled = { ...key, occasion: { kind: 'other', label: 'SECRET-xyz' } };
    await cache.set(labelled, makeSet('One', 'Two'));
    const names = await redis.keys('sugg:*');
    expect(names.some((name) => name.includes('SECRET'))).toBe(false);
  });

  it.each([
    ['not JSON', '{oops'],
    ['wrong schema version', JSON.stringify({ v: 2, messages: ['a', 'b'] })],
    ['wrong shape', JSON.stringify({ v: 1, messages: 'nope' })],
    ['invalid for the domain (one message)', JSON.stringify({ v: 1, messages: ['only one'] })],
    ['invalid for the domain (duplicates)', JSON.stringify({ v: 1, messages: ['Same', 'same'] })],
    ['a JSON null', 'null'],
  ])('treats a corrupt entry (%s) as a miss', async (_name, raw) => {
    const own = { ...key, tenantId: 'corrupt' };
    await redis.set(buildSuggestionCacheKey(own), raw);
    expect(await cache.get(own)).toBeUndefined();
  });
});
