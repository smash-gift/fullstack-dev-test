export type CachePolicy = {
  ttlMs: number;
  maxEntries: number;
};

export const DEFAULT_CACHE_POLICY: CachePolicy = { ttlMs: 60 * 60 * 1000, maxEntries: 500 };

export type Clock = () => number;

type Entry = { suggestions: string[]; expiresAt: number };

/**
 * In-memory cache of LLM suggestions, keyed by occasion and relationship. Entries expire after
 * the TTL; past the size cap the least recently used entry is dropped. One per process: in
 * production a shared store (Redis) would replace it.
 */
export class SuggestionCache {
  private readonly entries = new Map<string, Entry>();

  constructor(
    private readonly policy: CachePolicy = DEFAULT_CACHE_POLICY,
    private readonly now: Clock = Date.now,
  ) {}

  get(occasion: string, relationship: string): string[] | undefined {
    const key = cacheKey(occasion, relationship);
    const entry = this.entries.get(key);
    if (!entry) return undefined;
    if (entry.expiresAt <= this.now()) {
      this.entries.delete(key);
      return undefined;
    }
    // Re-insert to mark it as most recently used (a Map iterates in insertion order).
    this.entries.delete(key);
    this.entries.set(key, entry);
    return [...entry.suggestions];
  }

  set(occasion: string, relationship: string, suggestions: string[]): void {
    const key = cacheKey(occasion, relationship);
    this.entries.delete(key);
    this.entries.set(key, {
      suggestions: [...suggestions],
      expiresAt: this.now() + this.policy.ttlMs,
    });
    while (this.entries.size > this.policy.maxEntries) {
      const oldest = this.entries.keys().next().value;
      if (oldest === undefined) break;
      this.entries.delete(oldest);
    }
  }
}

function normalize(value: string): string {
  return value.trim().replace(/\s+/g, " ").toLowerCase();
}

function cacheKey(occasion: string, relationship: string): string {
  return JSON.stringify([normalize(occasion), normalize(relationship)]);
}
