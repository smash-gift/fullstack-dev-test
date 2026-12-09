import type { GiftRequest } from '../domain/gift-request.js';

export interface TokenUsage {
  inputTokens: number;
  outputTokens: number;
}

export interface GeneratedMessages {
  texts: string[];
  model: string;
  usage?: TokenUsage;
}

export interface MessageGenerator {
  // A property, not part of the result: the cache key needs it before the call.
  readonly promptVersion: string;
  generate(
    request: GiftRequest,
    options: { signal: AbortSignal },
  ): Promise<GeneratedMessages>;
}

export interface SuggestionCache {
  get(key: string): Promise<string[] | undefined>;
  set(key: string, texts: readonly string[], ttlSeconds: number): Promise<void>;
}

export type RateLimitDecision =
  { allowed: true } | { allowed: false; retryAfterSeconds: number };

export interface RateLimiter {
  consume(subject: string): Promise<RateLimitDecision>;
}

export interface TokenVerifier {
  verify(bearer: string): Promise<string>;
}

export type LogFields = Record<string, unknown>;

export interface Logger {
  info(message: string, fields?: LogFields): void;
  warn(message: string, fields?: LogFields): void;
  error(message: string, fields?: LogFields): void;
}

export interface Clock {
  now(): number;
}

export type Sleep = (ms: number) => Promise<void>;
