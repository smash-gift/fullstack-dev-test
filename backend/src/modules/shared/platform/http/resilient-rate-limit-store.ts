import type { Redis } from 'ioredis';

interface Counter {
  readonly current: number;
  readonly ttl: number;
}
type Callback = (error: Error | null, result?: Counter) => void;

// Atomic fixed window: INCR, arm the expiry on the first hit (and re-arm if a crash left a key
// without TTL, which would otherwise block that key forever). Returns {count, ttl in ms}.
const INCR_SCRIPT = `
local current = redis.call('INCR', KEYS[1])
local ttl = redis.call('PTTL', KEYS[1])
if current == 1 or ttl < 0 then
  redis.call('PEXPIRE', KEYS[1], ARGV[1])
  ttl = tonumber(ARGV[1])
end
return {current, ttl}
`;

const DEFAULT_MAX_LOCAL_KEYS = 10_000;
const DEFAULT_REDIS_COOLDOWN_MS = 5000;

interface LocalWindow {
  count: number;
  resetAt: number;
}

// Per-process fixed window. Used only while Redis is failing: counters are NOT shared between
// replicas, so each replica enforces its own (smaller) share. Bounded LRU: a Map iterates in
// insertion order, so delete+set on every access keeps the least recently used key first and
// eviction is O(1). A scan for expired keys would cost O(n) per hit exactly when the process is
// busiest, and dropping a live key at random would hand its owner a fresh window.
class LocalWindows {
  private readonly windows = new Map<string, LocalWindow>();

  constructor(private readonly maxKeys: number) {}

  incr(key: string, timeWindow: number): Counter {
    const now = Date.now();
    let window = this.windows.get(key);
    this.windows.delete(key);
    if (window === undefined || window.resetAt <= now) {
      window = { count: 0, resetAt: now + timeWindow };
    }
    window.count += 1;
    this.windows.set(key, window);
    if (this.windows.size > this.maxKeys) {
      const oldest = this.windows.keys().next();
      if (!oldest.done) this.windows.delete(oldest.value);
    }
    return { current: window.count, ttl: window.resetAt - now };
  }
}

export interface ResilientStoreOptions {
  // Redis down: each replica allows `max / fallbackDivisor` per window (at least 1). Default 2 =
  // the two API replicas of the deployment, so the whole fleet stays near the configured limit.
  readonly fallbackDivisor?: number | undefined;
  readonly keyPrefix?: string;
  // Bound of the local fallback counters (LRU).
  readonly maxLocalKeys?: number;
  // After a Redis failure, skip Redis for this long and go straight to the local counters. A hung
  // Redis costs the 200 ms command timeout per command, and a request runs up to four limiters:
  // without the latch every request would pay up to ~800 ms. The first request after the
  // cooldown probes Redis again (a success clears the latch).
  readonly redisCooldownMs?: number;
  // Called on every Redis failure (the caller decides how to throttle logging).
  readonly onRedisError?: (error: unknown) => void;
}

/**
 * `@fastify/rate-limit` store: a shared Redis counter (so N replicas enforce one limit) that
 * degrades to a conservative per-process counter when Redis fails, instead of either blocking
 * every request or dropping the limit entirely (plain `skipOnError` only does the latter).
 *
 * A custom store rather than the plugin's RedisStore: the plugin's file is a deep, untyped
 * import, and its store has no hook for a fallback. The contract implemented is the documented
 * `FastifyRateLimitStore` (`incr` + `child`).
 */
export class ResilientRateLimitStore {
  private readonly local: LocalWindows;
  private readonly redisCooldownMs: number;
  private redisRetryAt = 0;
  private readonly fallbackDivisor: number;
  private readonly keyPrefix: string;

  constructor(
    private readonly redis: Redis,
    private readonly options: ResilientStoreOptions = {},
  ) {
    this.fallbackDivisor = Math.max(1, options.fallbackDivisor ?? 2);
    this.keyPrefix = options.keyPrefix ?? 'rl:';
    this.local = new LocalWindows(options.maxLocalKeys ?? DEFAULT_MAX_LOCAL_KEYS);
    this.redisCooldownMs = options.redisCooldownMs ?? DEFAULT_REDIS_COOLDOWN_MS;
  }

  incr(key: string, callback: Callback, timeWindow: number, max: number): void {
    if (Date.now() < this.redisRetryAt) {
      callback(null, this.localIncr(key, timeWindow, max));
      return;
    }
    this.redis
      .eval(INCR_SCRIPT, 1, `${this.keyPrefix}${key}`, String(timeWindow))
      .then(
        (raw) => {
          this.redisRetryAt = 0;
          const [current, ttl] = raw as [number, number];
          callback(null, { current, ttl });
        },
        (error: unknown) => {
          // Two-argument then: a throwing callback above is not routed into this branch, which
          // would count the hit twice and call the callback twice.
          this.redisRetryAt = Date.now() + this.redisCooldownMs;
          this.options.onRedisError?.(error);
          callback(null, this.localIncr(key, timeWindow, max));
        },
      )
      .catch(() => {
        // Only a throwing callback lands here (the plugin's callback just settles a promise, so in
        // practice never). It must not become an unhandled rejection, which crashes Node 22.
      });
  }

  private localIncr(key: string, timeWindow: number, max: number): Counter {
    const local = this.local.incr(key, timeWindow);
    const allowed = Math.max(1, Math.floor(max / this.fallbackDivisor));
    // The plugin compares `current` with the real `max`, so past the reduced local cap we
    // report max + 1 to make it reject.
    return local.current > allowed ? { current: max + 1, ttl: local.ttl } : local;
  }

  // The plugin asks for a per-route child store; counters here are keyed explicitly by the
  // caller (ip:/tenant:/user:), so all limiters share this one store.
  child(): this {
    return this;
  }
}
