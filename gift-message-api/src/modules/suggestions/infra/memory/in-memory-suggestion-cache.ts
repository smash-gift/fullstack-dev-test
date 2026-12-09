import type { Clock } from '../../../../shared/time/time.port.js';
import type { SuggestionCache } from '../../application/ports/suggestion-cache.port.js';

export class InMemorySuggestionCache implements SuggestionCache {
  private readonly entries = new Map<
    string,
    { texts: string[]; expiresAt: number }
  >();

  constructor(private readonly clock: Clock) {}

  get(key: string): Promise<string[] | undefined> {
    const entry = this.entries.get(key);
    const fresh = entry && entry.expiresAt > this.clock.now();
    return Promise.resolve(fresh ? entry.texts : undefined);
  }

  set(key: string, texts: readonly string[], ttlSeconds: number) {
    this.entries.set(key, {
      texts: [...texts],
      expiresAt: this.clock.now() + ttlSeconds * 1000,
    });
    return Promise.resolve();
  }
}
