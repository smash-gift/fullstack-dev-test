export interface SuggestionPool {
  size(key: string): Promise<number>;
  /** Up to `count` distinct random members. */
  sample(key: string, count: number): Promise<string[]>;
  /** The TTL is set when the key is created and never renewed (SPEC §9). */
  add(key: string, messages: string[], ttlSeconds: number): Promise<void>;
}
