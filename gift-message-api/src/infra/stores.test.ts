import { randomUUID } from 'node:crypto';
import { initializeApp } from 'firebase-admin/app';
import { getFirestore, type Firestore } from 'firebase-admin/firestore';
import { beforeAll, beforeEach, describe, expect, test } from 'vitest';
import type {
  Clock,
  RateLimiter,
  SuggestionCache,
} from '../application/ports.js';
import { FirestoreRateLimiter } from './firestore/firestore-rate-limiter.js';
import { FirestoreSuggestionCache } from './firestore/firestore-suggestion-cache.js';
import type { RateLimitSettings } from './fixed-window.js';
import { InMemoryRateLimiter } from './memory/in-memory-rate-limiter.js';
import { InMemorySuggestionCache } from './memory/in-memory-suggestion-cache.js';

// The start of a one-minute window.
const START = Date.UTC(2026, 11, 8, 12, 0, 0);
const TEXTS = ['Happy birthday, friend!', 'Cheers to another great year!'];
const LIMIT: RateLimitSettings = { max: 2, windowSeconds: 60 };

interface Stores {
  cache(clock: Clock): SuggestionCache;
  rateLimiter(clock: Clock, settings: RateLimitSettings): RateLimiter;
}

// One contract for both implementations, so the in-memory ones used in tests
// behave like Firestore.
function describeStores(stores: Stores) {
  let now: number;
  const clock: Clock = { now: () => now };
  // Unique per test: the emulator keeps documents across tests.
  let key: string;

  beforeEach(() => {
    now = START;
    key = randomUUID();
  });

  describe('suggestion cache', () => {
    test('returns what was set until the TTL passes', async () => {
      const cache = stores.cache(clock);
      await cache.set(key, TEXTS, 60);

      now = START + 59_999;
      await expect(cache.get(key)).resolves.toEqual(TEXTS);
      now = START + 60_000;
      await expect(cache.get(key)).resolves.toBeUndefined();
    });

    test('misses an unknown key', async () => {
      await expect(stores.cache(clock).get(key)).resolves.toBeUndefined();
    });
  });

  describe('rate limiter', () => {
    test('refuses past the limit until the window ends', async () => {
      const limiter = stores.rateLimiter(clock, LIMIT);
      await limiter.consume(key);
      await limiter.consume(key);

      now = START + 15_500;
      await expect(limiter.consume(key)).resolves.toEqual({
        allowed: false,
        retryAfterSeconds: 45,
      });
      now = START + 60_000;
      await expect(limiter.consume(key)).resolves.toEqual({ allowed: true });
    });

    test('counts each subject apart', async () => {
      const limiter = stores.rateLimiter(clock, { ...LIMIT, max: 1 });

      await expect(limiter.consume(key)).resolves.toEqual({ allowed: true });
      await expect(limiter.consume(`${key}-other`)).resolves.toEqual({
        allowed: true,
      });
    });

    test('allows no more than the limit under concurrent calls', async () => {
      const limiter = stores.rateLimiter(clock, LIMIT);

      const decisions = await Promise.all(
        Array.from({ length: 5 }, () => limiter.consume(key)),
      );

      expect(decisions.filter((decision) => decision.allowed)).toHaveLength(2);
    });
  });
}

describe('in-memory stores', () => {
  describeStores({
    cache: (clock) => new InMemorySuggestionCache(clock),
    rateLimiter: (clock, settings) => new InMemoryRateLimiter(clock, settings),
  });
});

// Runs under `npm run test:emulator`, which starts the Firestore emulator.
describe.skipIf(!process.env.FIRESTORE_EMULATOR_HOST)(
  'Firestore stores',
  () => {
    let db: Firestore;
    beforeAll(() => {
      db = getFirestore(initializeApp({ projectId: 'demo-gift-message' }));
    });

    describeStores({
      cache: (clock) => new FirestoreSuggestionCache(db, clock),
      rateLimiter: (clock, settings) =>
        new FirestoreRateLimiter(db, clock, settings),
    });
  },
);
