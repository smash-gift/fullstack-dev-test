import type { Result } from '../../../shared/kernel/index.js';
import type { Locale, Occasion, Relationship, SuggestionSet } from '../../domain/index.js';
import type { TenantSnapshot } from '../tenant-snapshot.js';

export interface GenerationRequest {
  readonly tenant: TenantSnapshot;
  readonly occasion: Occasion;
  readonly relationship: Relationship;
  readonly locale: Locale;
}

export interface TokenUsage {
  readonly inputTokens: number;
  readonly outputTokens: number;
}

export interface GeneratedMessages {
  readonly messages: SuggestionSet;
  readonly usage: TokenUsage;
}

// Closed list so the fallback metric `fallback_total{reason}` has bounded cardinality and each
// adapter (Gemini mapping, resilience decorators) must classify its failures explicitly.
export const GENERATION_FAILURE_REASONS = [
  'timeout',
  'rate_limited',
  'unavailable',
  'safety',
  'invalid_output',
  'auth',
  'circuit_open',
  'bulkhead_full',
  'disabled',
  'unexpected',
] as const;
export type GenerationFailureReason = (typeof GENERATION_FAILURE_REASONS)[number];

// Whether another attempt can succeed. The retry policy (task 6.1) retries only these; the others
// either fail the same way again (safety, invalid_output, auth: retrying burns quota and tokens)
// or come from the resilience layer itself. A Record so a new reason cannot be added unclassified.
const TRANSIENT: Readonly<Record<GenerationFailureReason, boolean>> = {
  timeout: true,
  rate_limited: true,
  unavailable: true,
  safety: false,
  invalid_output: false,
  auth: false,
  circuit_open: false,
  bulkhead_full: false,
  disabled: false,
  unexpected: false,
};

export const isTransientFailure = (reason: GenerationFailureReason): boolean => TRANSIENT[reason];

// Whether a failure says "the provider path is unhealthy" (circuit breaker handleWhen, task 6.1,
// design decision 5). Counted: outages, throttling, timeouts and auth (a revoked key fails every
// call, so the breaker should stop paying for them). 'unexpected' counts too: a wrong model name,
// a 501 or an unknown error repeats on every call just the same, and opening the breaker turns it
// into a cheap fallback plus an alert instead of a wasted call per request. Not counted: content
// outcomes of a healthy provider (safety, invalid_output) and the resilience layer's own
// rejections (circuit_open, bulkhead_full) or configuration (disabled).
const BREAKER: Readonly<Record<GenerationFailureReason, boolean>> = {
  timeout: true,
  rate_limited: true,
  unavailable: true,
  auth: true,
  unexpected: true,
  safety: false,
  invalid_output: false,
  circuit_open: false,
  bulkhead_full: false,
  disabled: false,
};

export const countsTowardBreaker = (reason: GenerationFailureReason): boolean => BREAKER[reason];

export interface GenerationFailure {
  readonly reason: GenerationFailureReason;
  // Tokens the provider billed before failing (e.g. SAFETY or invalid JSON after a full
  // completion). Absent when unknown or nothing was billed; kept for cost accounting in history.
  readonly usage?: TokenUsage;
  // Provider's "retry after" hint (Gemini RetryInfo on a 429), in milliseconds. The retry policy
  // honours it only when it fits the remaining deadline. Absent when the provider gave none.
  readonly retryAfterMs?: number;
}

export interface GenerateOptions {
  // Cancels the call (outer deadline, cockatiel timeout). Implementations must forward it to the
  // provider so an abandoned call stops holding a socket, and answer with 'timeout' once aborted.
  readonly signal?: AbortSignal;
}

export interface MessageGenerator {
  // Part of the cache key: changing the prompt must not serve answers produced by the old one.
  // Owned by the prompt builder, exposed here so the use case does not depend on it.
  readonly promptVersion: string;
  // Implementations must enforce their own deadline: single-flight followers wait as long as the leader.
  // Expected failures come back as Err; a rejection is treated by the use case as 'unexpected'.
  generate(
    request: GenerationRequest,
    options?: GenerateOptions,
  ): Promise<Result<GeneratedMessages, GenerationFailure>>;
}
