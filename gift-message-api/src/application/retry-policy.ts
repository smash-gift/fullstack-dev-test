import { LlmError, LlmRateLimitedError } from '../domain/errors.js';
import type { Clock, Sleep } from './ports.js';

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

export async function runWithRetry<T>(
  operation: (attempt: number) => Promise<T>,
  options: RetryOptions,
): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await operation(attempt);
    } catch (error) {
      if (
        !(error instanceof LlmError) ||
        !error.retryable ||
        attempt >= options.maxAttempts
      ) {
        throw error;
      }
      const delay = nextDelay(error, attempt, options);
      if (options.clock.now() + delay >= options.deadline) throw error;
      await options.sleep(delay);
    }
  }
}

function nextDelay(
  error: LlmError,
  attempt: number,
  { baseDelayMs, maxDelayMs, random = Math.random }: RetryOptions,
): number {
  if (
    error instanceof LlmRateLimitedError &&
    error.retryAfterMs !== undefined
  ) {
    return error.retryAfterMs;
  }
  const cap = Math.min(maxDelayMs, baseDelayMs * 2 ** (attempt - 1));
  return Math.round(random() * cap);
}
