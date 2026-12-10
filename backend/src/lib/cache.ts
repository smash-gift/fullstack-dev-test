export interface TtlCache {
  get(key: string): string[] | undefined;
  set(key: string, value: string[]): void;
  readonly size: number;
}

interface Entry {
  value: string[];
  expiresAt: number;
}

/**
 * Minimal in-memory cache with TTL and a hard entry cap.
 * It is intentionally process-local: it is enough for this test, but a
 * production deployment with multiple instances would need a shared cache.
 */
export function createTtlCache(options: { ttlMs: number; maxEntries?: number }): TtlCache {
  const maxEntries = options.maxEntries ?? 200;
  const entries = new Map<string, Entry>();

  function removeExpired(now: number): void {
    for (const [key, entry] of entries) {
      if (entry.expiresAt <= now) {
        entries.delete(key);
      }
    }
  }

  return {
    get(key) {
      if (options.ttlMs <= 0) return undefined;

      const entry = entries.get(key);
      if (!entry) return undefined;

      if (entry.expiresAt <= Date.now()) {
        entries.delete(key);
        return undefined;
      }

      return entry.value;
    },

    set(key, value) {
      if (options.ttlMs <= 0) return;

      const now = Date.now();
      removeExpired(now);

      if (entries.size >= maxEntries) {
        const oldestKey = entries.keys().next().value;
        if (oldestKey !== undefined) entries.delete(oldestKey);
      }

      entries.set(key, { value, expiresAt: now + options.ttlMs });
    },

    get size() {
      return entries.size;
    },
  };
}

export function createNoopCache(): TtlCache {
  return {
    get: () => undefined,
    set: () => undefined,
    size: 0,
  };
}
