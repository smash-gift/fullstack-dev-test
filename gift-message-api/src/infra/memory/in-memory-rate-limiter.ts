import type {
  Clock,
  RateLimitDecision,
  RateLimiter,
} from '../../application/ports.js';
import { fixedWindow, type RateLimitSettings } from '../fixed-window.js';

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
