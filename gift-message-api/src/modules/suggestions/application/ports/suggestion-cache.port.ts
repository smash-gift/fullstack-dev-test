export interface SuggestionCache {
  get(key: string): Promise<string[] | undefined>;
  set(key: string, texts: readonly string[], ttlSeconds: number): Promise<void>;
}
