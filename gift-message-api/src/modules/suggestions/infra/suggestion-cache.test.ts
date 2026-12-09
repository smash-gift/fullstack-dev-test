import { randomUUID } from 'node:crypto';
import { initializeApp } from 'firebase-admin/app';
import { getFirestore, type Firestore } from 'firebase-admin/firestore';
import { beforeAll, beforeEach, describe, expect, test } from 'vitest';
import type { Clock } from '../../../shared/time/time.port.js';
import type { SuggestionCache } from '../application/ports/suggestion-cache.port.js';
import { FirestoreSuggestionCache } from './firestore/firestore-suggestion-cache.js';
import { InMemorySuggestionCache } from './memory/in-memory-suggestion-cache.js';

const START = Date.UTC(2026, 11, 8, 12, 0, 0);
const TEXTS = ['Happy birthday, friend!', 'Cheers to another great year!'];

// One contract for both caches, so the in-memory one used in tests behaves
// like Firestore.
function describeCache(makeCache: (clock: Clock) => SuggestionCache) {
  let now: number;
  const clock: Clock = { now: () => now };
  // Unique per test: the emulator keeps documents across tests.
  let key: string;

  beforeEach(() => {
    now = START;
    key = randomUUID();
  });

  test('returns what was set until the TTL passes', async () => {
    const cache = makeCache(clock);
    await cache.set(key, TEXTS, 60);

    now = START + 59_999;
    await expect(cache.get(key)).resolves.toEqual(TEXTS);
    now = START + 60_000;
    await expect(cache.get(key)).resolves.toBeUndefined();
  });

  test('misses an unknown key', async () => {
    await expect(makeCache(clock).get(key)).resolves.toBeUndefined();
  });
}

describe('in-memory suggestion cache', () => {
  describeCache((clock) => new InMemorySuggestionCache(clock));
});

// Runs under `npm run test:emulator`, which starts the Firestore emulator.
describe.skipIf(!process.env.FIRESTORE_EMULATOR_HOST)(
  'Firestore suggestion cache',
  () => {
    let db: Firestore;
    beforeAll(() => {
      db = getFirestore(initializeApp({ projectId: 'demo-gift-message' }));
    });

    describeCache((clock) => new FirestoreSuggestionCache(db, clock));
  },
);
