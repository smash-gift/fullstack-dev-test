import type { Redis } from 'ioredis';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ResilientRateLimitStore } from './resilient-rate-limit-store.js';

const incr = (store: ResilientRateLimitStore, key: string, max: number) =>
  new Promise<{ current: number; ttl: number }>((resolve, reject) => {
    store.incr(
      key,
      (error, result) => {
        if (error !== null || result === undefined) reject(error ?? new Error('no result'));
        else resolve(result);
      },
      60_000,
      max,
    );
  });

const fakeRedis = (evalImpl: () => Promise<unknown>): Redis =>
  ({ eval: evalImpl }) as unknown as Redis;

describe('ResilientRateLimitStore', () => {
  it('uses the Redis counter when Redis answers', async () => {
    const store = new ResilientRateLimitStore(fakeRedis(() => Promise.resolve([3, 42_000])));
    expect(await incr(store, 'k', 10)).toEqual({ current: 3, ttl: 42_000 });
  });

  it('falls back to a local counter capped at max / divisor and reports the failure', async () => {
    const onRedisError = vi.fn();
    const store = new ResilientRateLimitStore(
      fakeRedis(() => Promise.reject(new Error('down'))),
      { fallbackDivisor: 2, onRedisError },
    );
    // max 10 -> local cap 5: hits 1..5 pass through, the 6th is reported as over the real max.
    const seen: number[] = [];
    for (let i = 0; i < 6; i += 1) seen.push((await incr(store, 'k', 10)).current);
    expect(seen).toEqual([1, 2, 3, 4, 5, 11]);
    // Reported once: the latch then skips Redis, so the other 5 hits never retry it.
    expect(onRedisError).toHaveBeenCalledTimes(1);
  });

  it('never lets the local cap drop below 1', async () => {
    const store = new ResilientRateLimitStore(
      fakeRedis(() => Promise.reject(new Error('down'))),
      { fallbackDivisor: 100 },
    );
    expect((await incr(store, 'k', 3)).current).toBe(1);
    expect((await incr(store, 'k', 3)).current).toBe(4);
  });

  it('calls the callback exactly once even if it throws on the success path', async () => {
    const store = new ResilientRateLimitStore(fakeRedis(() => Promise.resolve([1, 1000])));
    const callback = vi.fn(() => {
      throw new Error('boom in callback');
    });
    const unhandled: unknown[] = [];
    const onUnhandled = (reason: unknown) => unhandled.push(reason);
    process.on('unhandledRejection', onUnhandled);
    store.incr('k', callback, 60_000, 10);
    await new Promise((resolve) => setTimeout(resolve, 20));
    process.off('unhandledRejection', onUnhandled);
    expect(callback).toHaveBeenCalledTimes(1);
  });

  describe('local fallback memory', () => {
    it('evicts the least recently used key past the bound, keeping hot keys intact', async () => {
      const store = new ResilientRateLimitStore(
        fakeRedis(() => Promise.reject(new Error('down'))),
        { fallbackDivisor: 1, maxLocalKeys: 3 },
      );
      await incr(store, 'a', 100);
      await incr(store, 'a', 100); // a = 2
      await incr(store, 'b', 100);
      await incr(store, 'c', 100);
      await incr(store, 'a', 100); // a = 3, now the most recent
      await incr(store, 'd', 100); // over the bound: evicts b (least recently used), not a
      expect((await incr(store, 'a', 100)).current).toBe(4);
      expect((await incr(store, 'b', 100)).current).toBe(1); // b was evicted: fresh window
    });

    it('stays fast under a flood of distinct keys', async () => {
      const store = new ResilientRateLimitStore(
        fakeRedis(() => Promise.reject(new Error('down'))),
        { maxLocalKeys: 1000 },
      );
      const start = performance.now();
      for (let i = 0; i < 20_000; i += 1) await incr(store, `k${String(i)}`, 100);
      // O(1) per hit: a per-hit scan of 1000 live keys would cost seconds here.
      expect(performance.now() - start).toBeLessThan(1500);
    });
  });

  describe('unhealthy latch', () => {
    afterEach(() => {
      vi.useRealTimers();
    });

    it('skips Redis for the cooldown after a failure, then probes again', async () => {
      vi.useFakeTimers({ toFake: ['Date'] });
      const redisEval = vi.fn(() => Promise.reject(new Error('timeout')));
      const store = new ResilientRateLimitStore(fakeRedis(redisEval), {
        redisCooldownMs: 5000,
      });
      await incr(store, 'a', 10);
      await incr(store, 'b', 10);
      await incr(store, 'c', 10);
      // Four limiters per request would otherwise pay the Redis timeout four times.
      expect(redisEval).toHaveBeenCalledTimes(1);

      vi.setSystemTime(Date.now() + 5001);
      await incr(store, 'a', 10);
      expect(redisEval).toHaveBeenCalledTimes(2);
    });

    it('goes back to Redis as soon as a probe succeeds', async () => {
      vi.useFakeTimers({ toFake: ['Date'] });
      let healthy = false;
      const redisEval = vi.fn(() =>
        healthy ? Promise.resolve([7, 1000]) : Promise.reject(new Error('down')),
      );
      const store = new ResilientRateLimitStore(fakeRedis(redisEval), { redisCooldownMs: 5000 });
      await incr(store, 'a', 10);
      healthy = true;
      vi.setSystemTime(Date.now() + 5001);
      expect((await incr(store, 'a', 10)).current).toBe(7);
      expect((await incr(store, 'a', 10)).current).toBe(7);
      expect(redisEval).toHaveBeenCalledTimes(3);
    });
  });
});
