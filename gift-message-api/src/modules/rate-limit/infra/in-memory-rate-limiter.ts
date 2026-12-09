import type { Clock } from '../../../shared/time/time.port.js';
import type {
  RateLimitDecision,
  RateLimiter,
} from '../application/ports/rate-limiter.port.js';
import { fixedWindow } from '../domain/fixed-window.js';
import type { RateLimitSettings } from '../domain/rate-limit.types.js';

export class InMemoryRateLimiter implements RateLimiter {
  private readonly counts = new Map<string, number>();

  constructor(
    private readonly clock: Clock,
    private readonly settings: RateLimitSettings,
  ) {}

  consume(subject: string): Promise<RateLimitDecision> {
    const window = fixedWindow(this.clock.now(), this.settings.windowSeconds);
    const key = `${subject}_${window.index}`;
    const count = this.counts.get(key) ?? 0;
    if (count >= this.settings.max) {
      return Promise.resolve({
        allowed: false,
        retryAfterSeconds: window.retryAfterSeconds,
      });
    }
    this.counts.set(key, count + 1);
    return Promise.resolve({ allowed: true });
  }
}
