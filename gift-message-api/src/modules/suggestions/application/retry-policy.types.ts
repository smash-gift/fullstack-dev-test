import type { Clock, Sleep } from '../../../shared/time/time.port.js';

export interface RetryOptions {
  maxAttempts: number;
  // Same time base as `clock.now()`.
  deadline: number;
  baseDelayMs: number;
  maxDelayMs: number;
  clock: Clock;
  sleep: Sleep;
  random?: () => number;
}
