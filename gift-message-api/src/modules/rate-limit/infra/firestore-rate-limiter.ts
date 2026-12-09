import { Timestamp, type Firestore } from 'firebase-admin/firestore';
import type { Clock } from '../../../shared/time/time.port.js';
import type {
  RateLimitDecision,
  RateLimiter,
} from '../application/ports/rate-limiter.port.js';
import { fixedWindow } from '../domain/fixed-window.js';
import type { RateLimitSettings } from '../domain/rate-limit.types.js';

export class FirestoreRateLimiter implements RateLimiter {
  constructor(
    private readonly db: Firestore,
    private readonly clock: Clock,
    private readonly settings: RateLimitSettings,
  ) {}

  async consume(subject: string): Promise<RateLimitDecision> {
    const window = fixedWindow(this.clock.now(), this.settings.windowSeconds);
    const ref = this.db
      .collection('rateLimits')
      .doc(`${subject}_${window.index}`);

    const allowed = await this.db.runTransaction(async (transaction) => {
      const snapshot = await transaction.get(ref);
      const count = (snapshot.get('count') as number | undefined) ?? 0;
      if (count >= this.settings.max) return false;
      // expiresAt lets a TTL policy delete past windows.
      transaction.set(ref, {
        count: count + 1,
        expiresAt: Timestamp.fromMillis(window.endsAt),
      });
      return true;
    });

    return allowed
      ? { allowed: true }
      : { allowed: false, retryAfterSeconds: window.retryAfterSeconds };
  }
}
