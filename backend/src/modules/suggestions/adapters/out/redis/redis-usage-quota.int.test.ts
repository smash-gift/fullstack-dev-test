import type { StartedRedisContainer } from '@testcontainers/redis';
import type { Redis } from 'ioredis';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { TenantId } from '../../../../shared/kernel/index.js';
import { createRedisClient } from '../../../../shared/platform/redis.js';
import type { QuotaDecision } from '../../../application/ports/usage-quota.js';
import { MutableClock } from './testing/helpers.js';
import { unwrap } from '../../../domain/testing.js';
import { RedisUsageQuota } from './redis-usage-quota.js';
import { startRedis, waitUntilReady } from './testing/redis-container.js';

// Needs Docker (Testcontainers) but not the Firebase emulators.
let container: StartedRedisContainer;
let redisA: Redis;
let redisB: Redis;
let clock: MutableClock;
let quotaA: RedisUsageQuota;
let quotaB: RedisUsageQuota;

const tenant = (id: string): TenantId => unwrap(TenantId.create(id));
let counter = 0;
// Each test gets its own tenant so counters never leak between tests.
const freshTenant = (): TenantId => tenant(`t-${String(++counter)}`);

beforeAll(async () => {
  container = await startRedis();
  const config = { REDIS_URL: container.getConnectionUrl() };
  // Two clients stand for two backend replicas sharing one Redis.
  redisA = createRedisClient(config);
  redisB = createRedisClient(config);
  await Promise.all([waitUntilReady(redisA), waitUntilReady(redisB)]);
  clock = new MutableClock(new Date('2026-12-10T12:00:00.000Z'));
  quotaA = new RedisUsageQuota(redisA, clock);
  quotaB = new RedisUsageQuota(redisB, clock);
}, 120_000);

afterAll(async () => {
  // Guards: when beforeAll failed (e.g. no Docker) these are unassigned, and a TypeError here
  // would bury the clear "need Docker" message.
  (redisA as Redis | undefined)?.disconnect();
  (redisB as Redis | undefined)?.disconnect();
  await (container as StartedRedisContainer | undefined)?.stop();
});

const ticketOf = (decision: QuotaDecision): string => {
  if (!decision.allowed) throw new Error('expected an allowed decision');
  return decision.ticket;
};

describe('RedisUsageQuota (real Redis)', () => {
  it('allows up to the limit and then denies', async () => {
    const id = freshTenant();
    expect(await quotaA.tryConsume(id, 2)).toMatchObject({ allowed: true });
    expect(await quotaA.tryConsume(id, 2)).toMatchObject({ allowed: true });
    expect(await quotaA.tryConsume(id, 2)).toMatchObject({ allowed: false });
  });

  it('never exceeds the limit with concurrent calls from two replicas', async () => {
    const id = freshTenant();
    const limit = 5;
    const decisions = await Promise.all(
      Array.from({ length: 50 }, (_, i) => (i % 2 === 0 ? quotaA : quotaB).tryConsume(id, limit)),
    );
    expect(decisions.filter((d) => d.allowed)).toHaveLength(limit);
    expect(await redisA.get(`quota:${id.value}:2026-12`)).toBe(String(limit));
  });

  it('reports seconds until the next UTC month and expires the key after it', async () => {
    const id = freshTenant();
    await quotaA.tryConsume(id, 1);
    const denied = await quotaA.tryConsume(id, 1);
    // 2026-12-10T12:00Z to 2027-01-01T00:00Z = 21.5 days.
    expect(denied).toEqual({ allowed: false, retryAfterSeconds: 21.5 * 24 * 3600 });
    // Absolute expiry (EXPIREAT) is independent of the real clock Redis runs on: one day of
    // grace after the next month starts.
    const expiresAt = await redisA.expiretime(`quota:${id.value}:2026-12`);
    expect(expiresAt).toBe(Date.parse('2027-01-02T00:00:00Z') / 1000);
  });

  it('starts a fresh counter when the month rolls over', async () => {
    const id = freshTenant();
    const own = new MutableClock(new Date('2026-12-31T23:59:59.000Z'));
    const quota = new RedisUsageQuota(redisA, own);
    expect(await quota.tryConsume(id, 1)).toMatchObject({ allowed: true });
    expect(await quota.tryConsume(id, 1)).toEqual({ allowed: false, retryAfterSeconds: 1 });
    own.advance(1000); // 2027-01-01T00:00:00Z
    expect(await quota.tryConsume(id, 1)).toMatchObject({ allowed: true });
  });

  it('keeps tenants apart', async () => {
    const a = freshTenant();
    const b = freshTenant();
    await quotaA.tryConsume(a, 1);
    expect(await quotaA.tryConsume(a, 1)).toMatchObject({ allowed: false });
    expect(await quotaA.tryConsume(b, 1)).toMatchObject({ allowed: true });
  });

  it('release gives one unit back', async () => {
    const id = freshTenant();
    const first = await quotaA.tryConsume(id, 1);
    await quotaA.release(id, ticketOf(first));
    expect(await quotaA.tryConsume(id, 1)).toMatchObject({ allowed: true });
  });

  it('release never takes the counter below zero', async () => {
    const id = freshTenant();
    await quotaA.release(id, '2026-12');
    await quotaA.release(id, '2026-12');
    expect(await redisA.get(`quota:${id.value}:2026-12`)).toBeNull();
    // A negative counter would grant extra calls: with limit 1 only one may pass.
    expect(await quotaA.tryConsume(id, 1)).toMatchObject({ allowed: true });
    expect(await quotaA.tryConsume(id, 1)).toMatchObject({ allowed: false });
  });

  it('releases into the month it consumed from, even after the month rolled over', async () => {
    const id = freshTenant();
    const own = new MutableClock(new Date('2026-12-31T23:59:58.000Z'));
    const quota = new RedisUsageQuota(redisA, own);
    // Two units in December, one in January: January must stay at 1 after the December release.
    const december = await quota.tryConsume(id, 10);
    await quota.tryConsume(id, 10);
    own.advance(10_000); // 2027-01-01T00:00:08Z
    await quota.tryConsume(id, 10);
    await quota.release(id, ticketOf(december));
    expect(await redisA.get(`quota:${id.value}:2026-12`)).toBe('1');
    expect(await redisA.get(`quota:${id.value}:2027-01`)).toBe('1');
  });

  it('ignores a malformed ticket instead of touching an arbitrary key', async () => {
    const id = freshTenant();
    await quotaA.tryConsume(id, 5);
    await quotaA.release(id, '*');
    expect(await redisA.get(`quota:${id.value}:2026-12`)).toBe('1');
  });

  it('keeps working after Redis flushed its script cache (EVALSHA falls back to EVAL)', async () => {
    const id = freshTenant();
    await quotaA.tryConsume(id, 5);
    await redisA.script('FLUSH');
    expect(await quotaA.tryConsume(id, 5)).toMatchObject({ allowed: true });
    expect(await redisA.get(`quota:${id.value}:2026-12`)).toBe('2');
  });
});
