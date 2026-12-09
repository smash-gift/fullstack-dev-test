export type RateLimitDecision =
  { allowed: true } | { allowed: false; retryAfterSeconds: number };

export interface RateLimiter {
  consume(subject: string): Promise<RateLimitDecision>;
}
