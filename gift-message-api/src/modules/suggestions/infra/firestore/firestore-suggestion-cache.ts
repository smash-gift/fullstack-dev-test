import { createHash } from 'node:crypto';
import { Timestamp, type Firestore } from 'firebase-admin/firestore';
import type { Clock } from '../../../../shared/time/time.port.js';
import type { SuggestionCache } from '../../application/ports/suggestion-cache.port.js';

interface CacheEntry {
  texts: string[];
  expiresAt: Timestamp;
}

export class FirestoreSuggestionCache implements SuggestionCache {
  constructor(
    private readonly db: Firestore,
    private readonly clock: Clock,
  ) {}

  async get(key: string): Promise<string[] | undefined> {
    const snapshot = await this.doc(key).get();
    const entry = snapshot.data() as CacheEntry | undefined;
    // The TTL policy deletes expired documents, but not right away.
    if (!entry || entry.expiresAt.toMillis() <= this.clock.now()) {
      return undefined;
    }
    return entry.texts;
  }

  async set(key: string, texts: readonly string[], ttlSeconds: number) {
    const entry: CacheEntry = {
      texts: [...texts],
      expiresAt: Timestamp.fromMillis(this.clock.now() + ttlSeconds * 1000),
    };
    await this.doc(key).set(entry);
  }

  private doc(key: string) {
    const id = createHash('sha256').update(key).digest('hex');
    return this.db.collection('suggestionCache').doc(id);
  }
}
