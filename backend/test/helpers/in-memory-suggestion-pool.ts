import type { RandomSource } from "../../src/application/ports/random-source.js";
import type { SuggestionPool } from "../../src/application/ports/suggestion-pool.js";
import { seededRandom } from "./seeded-random.js";

/** Set semantics like the Redis adapter. TTLs are recorded but never expire. */
export class InMemorySuggestionPool implements SuggestionPool {
  readonly sets = new Map<string, Set<string>>();
  readonly ttls = new Map<string, number>();
  /** Set it to make every operation reject, as when Redis is down. */
  error: Error | undefined;

  constructor(private readonly random: RandomSource = seededRandom()) {}

  async size(key: string): Promise<number> {
    this.throwIfDown();
    return this.sets.get(key)?.size ?? 0;
  }

  async sample(key: string, count: number): Promise<string[]> {
    this.throwIfDown();
    const rest = [...(this.sets.get(key) ?? [])];
    const picked: string[] = [];
    while (picked.length < count && rest.length > 0) {
      picked.push(...rest.splice(Math.floor(this.random.next() * rest.length), 1));
    }
    return picked;
  }

  async add(key: string, messages: string[], ttlSeconds: number): Promise<void> {
    this.throwIfDown();
    if (messages.length === 0) return;
    let set = this.sets.get(key);
    if (!set) {
      set = new Set();
      this.sets.set(key, set);
      this.ttls.set(key, ttlSeconds);
    }
    for (const message of messages) set.add(message);
  }

  private throwIfDown(): void {
    if (this.error) throw this.error;
  }
}
