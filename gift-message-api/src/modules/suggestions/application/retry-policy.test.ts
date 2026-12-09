import { describe, expect, test } from 'vitest';
import {
  LlmConfigurationError,
  LlmInvalidOutputError,
  LlmRateLimitedError,
  LlmTimeoutError,
  LlmUnavailableError,
} from '../domain/llm.errors.js';
import { runWithRetry } from './retry-policy.js';
import type { RetryOptions } from './retry-policy.types.js';

function setup(overrides: Partial<RetryOptions> = {}) {
  let now = 0;
  const sleeps: number[] = [];
  const options: RetryOptions = {
    maxAttempts: 4,
    deadline: 10_000,
    baseDelayMs: 100,
    maxDelayMs: 300,
    clock: { now: () => now },
    sleep: (ms) => {
      sleeps.push(ms);
      now += ms;
      return Promise.resolve();
    },
    random: () => 0.5,
    ...overrides,
  };
  return { options, sleeps };
}

// Fails with the given errors in order, then succeeds.
function failingWith(...errors: Error[]) {
  const attempts: number[] = [];
  const operation = (attempt: number) => {
    attempts.push(attempt);
    const error = errors[attempt - 1];
    return error ? Promise.reject(error) : Promise.resolve('ok');
  };
  return { operation, attempts };
}

describe('runWithRetry', () => {
  test('retries transient failures with capped exponential backoff and full jitter', async () => {
    const { options, sleeps } = setup();
    const { operation, attempts } = failingWith(
      new LlmTimeoutError(),
      new LlmUnavailableError(),
      new LlmRateLimitedError(),
    );

    await expect(runWithRetry(operation, options)).resolves.toBe('ok');
    expect(attempts).toEqual([1, 2, 3, 4]);
    // Half (random 0.5) of 100, 200, then 400 capped at 300.
    expect(sleeps).toEqual([50, 100, 150]);
  });

  test('stops at maxAttempts with the last error', async () => {
    const { options, sleeps } = setup({ maxAttempts: 2 });
    const last = new LlmUnavailableError();
    const { operation } = failingWith(new LlmTimeoutError(), last);

    await expect(runWithRetry(operation, options)).rejects.toBe(last);
    expect(sleeps).toHaveLength(1);
  });

  test.each([
    new LlmConfigurationError(),
    new LlmInvalidOutputError('count'),
    new TypeError('a bug'),
  ])('does not retry %s', async (error) => {
    const { options, sleeps } = setup();
    const { operation, attempts } = failingWith(error);

    await expect(runWithRetry(operation, options)).rejects.toBe(error);
    expect(attempts).toEqual([1]);
    expect(sleeps).toEqual([]);
  });

  test('stops when the next delay would pass the deadline', async () => {
    const { options, sleeps } = setup({ deadline: 120 });
    const last = new LlmTimeoutError();
    const { operation, attempts } = failingWith(new LlmTimeoutError(), last);

    await expect(runWithRetry(operation, options)).rejects.toBe(last);
    // 50 ms fits; 50 + 100 does not.
    expect(attempts).toEqual([1, 2]);
    expect(sleeps).toEqual([50]);
  });

  test("waits the provider's retryAfterMs when it fits the deadline", async () => {
    const { options, sleeps } = setup();
    const { operation } = failingWith(new LlmRateLimitedError(1_000));

    await expect(runWithRetry(operation, options)).resolves.toBe('ok');
    expect(sleeps).toEqual([1_000]);
  });

  test('gives up when retryAfterMs would pass the deadline', async () => {
    const { options, sleeps } = setup({ deadline: 500 });
    const error = new LlmRateLimitedError(1_000);
    const { operation } = failingWith(error);

    await expect(runWithRetry(operation, options)).rejects.toBe(error);
    expect(sleeps).toEqual([]);
  });
});
