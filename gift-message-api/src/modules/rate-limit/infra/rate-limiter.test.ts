import { randomUUID } from 'node:crypto';
import { initializeApp } from 'firebase-admin/app';
import { getFirestore, type Firestore } from 'firebase-admin/firestore';
import { beforeAll, beforeEach, describe, expect, test } from 'vitest';
import type { Clock } from '../../../shared/time/time.port.js';
import type { RateLimiter } from '../application/ports/rate-limiter.port.js';
import type { RateLimitSettings } from '../domain/rate-limit.types.js';
import { FirestoreRateLimiter } from './firestore-rate-limiter.js';
import { InMemoryRateLimiter } from './in-memory-rate-limiter.js';

// The start of a one-minute window.
const START = Date.UTC(2026, 11, 8, 12, 0, 0);
const LIMIT: RateLimitSettings = { max: 2, windowSeconds: 60 };

type MakeLimiter = (clock: Clock, settings: RateLimitSettings) => RateLimiter;

// One contract for both limiters, so the in-memory one used in tests behaves
// like Firestore.
function describeRateLimiter(makeLimiter: MakeLimiter) {
  let now: number;
  const clock: Clock = { now: () => now };
  // Unique per test: the emulator keeps documents across tests.
  let subject: string;

  beforeEach(() => {
    now = START;
    subject = randomUUID();
  });

  test('refuses past the limit until the window ends', async () => {
    const limiter = makeLimiter(clock, LIMIT);
    await limiter.consume(subject);
    await limiter.consume(subject);

    now = START + 15_500;
    await expect(limiter.consume(subject)).resolves.toEqual({
      allowed: false,
      retryAfterSeconds: 45,
    });
    now = START + 60_000;
    await expect(limiter.consume(subject)).resolves.toEqual({ allowed: true });
  });

  test('counts each subject apart', async () => {
    const limiter = makeLimiter(clock, { ...LIMIT, max: 1 });

    await expect(limiter.consume(subject)).resolves.toEqual({ allowed: true });
    await expect(limiter.consume(`${subject}-other`)).resolves.toEqual({
      allowed: true,
    });
  });

  test('allows no more than the limit under concurrent calls', async () => {
    const limiter = makeLimiter(clock, LIMIT);

    const decisions = await Promise.all(
      Array.from({ length: 5 }, () => limiter.consume(subject)),
    );

    expect(decisions.filter((decision) => decision.allowed)).toHaveLength(2);
  });
}

describe('in-memory rate limiter', () => {
  describeRateLimiter(
    (clock, settings) => new InMemoryRateLimiter(clock, settings),
  );
});

// Runs under `npm run test:emulator`, which starts the Firestore emulator.
describe.skipIf(!process.env.FIRESTORE_EMULATOR_HOST)(
  'Firestore rate limiter',
  () => {
    let db: Firestore;
    beforeAll(() => {
      db = getFirestore(initializeApp({ projectId: 'demo-gift-message' }));
    });

    describeRateLimiter(
      (clock, settings) => new FirestoreRateLimiter(db, clock, settings),
    );
  },
);
