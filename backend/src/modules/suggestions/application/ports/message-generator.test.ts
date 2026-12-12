import { describe, expect, it } from 'vitest';
import {
  countsTowardBreaker,
  GENERATION_FAILURE_REASONS,
  isTransientFailure,
} from './message-generator.js';
import type { GenerationFailureReason } from './message-generator.js';

// The retry policy (task 6.1) retries exactly these: anything else either cannot succeed on a
// second attempt (safety, invalid_output, auth) or comes from the resilience layer itself.
const TRANSIENT: readonly GenerationFailureReason[] = ['timeout', 'rate_limited', 'unavailable'];

// Design decision 5: the breaker counts provider health (outages, throttling, a revoked key and
// unknown errors), never content outcomes or the resilience layer's own rejections.
const BREAKER: readonly GenerationFailureReason[] = [
  'timeout',
  'rate_limited',
  'unavailable',
  'auth',
  'unexpected',
];

describe('isTransientFailure', () => {
  it.each(GENERATION_FAILURE_REASONS.map((reason) => [reason, TRANSIENT.includes(reason)]))(
    '%s -> transient=%s',
    (reason, expected) => {
      expect(isTransientFailure(reason)).toBe(expected);
    },
  );
});

describe('countsTowardBreaker', () => {
  it.each(GENERATION_FAILURE_REASONS.map((reason) => [reason, BREAKER.includes(reason)]))(
    '%s -> counts=%s',
    (reason, expected) => {
      expect(countsTowardBreaker(reason)).toBe(expected);
    },
  );
});
