import {
  APIConnectionError,
  APIError,
  InternalServerError,
  RateLimitError,
} from 'openai';
import { z } from 'zod';
import {
  LlmConfigurationError,
  type LlmError,
  LlmInvalidOutputError,
  LlmRateLimitedError,
  LlmTimeoutError,
  LlmUnavailableError,
} from '../../domain/llm.errors.js';

// Undefined when the error did not come from the provider call.
export function toLlmError(
  error: unknown,
  signal: AbortSignal,
): LlmError | undefined {
  const options = { cause: error };
  // The signal is the attempt's timeout.
  if (signal.aborted) return new LlmTimeoutError(options);
  if (error instanceof SyntaxError || error instanceof z.ZodError) {
    return new LlmInvalidOutputError('not the requested schema', options);
  }
  if (error instanceof RateLimitError) return fromRateLimit(error, options);
  if (isTransient(error)) return new LlmUnavailableError(options);
  // Any other answer from the API is a 4xx.
  if (error instanceof APIError && error.status !== undefined) {
    return new LlmConfigurationError(options);
  }
  return undefined;
}

function fromRateLimit(error: RateLimitError, options: ErrorOptions) {
  // An account out of credit also gets a 429, but waiting does not fix it.
  return error.code === 'insufficient_quota'
    ? new LlmConfigurationError(options)
    : new LlmRateLimitedError(retryAfterMs(error.headers), options);
}

function isTransient(error: unknown): boolean {
  return (
    error instanceof InternalServerError ||
    error instanceof APIConnectionError ||
    // Request and lock timeouts: transient, as the SDK itself treats them.
    (error instanceof APIError && [408, 409].includes(Number(error.status)))
  );
}

function retryAfterMs(headers: Headers): number | undefined {
  const ms = Number(headers.get('retry-after-ms'));
  if (ms > 0) return ms;
  const seconds = Number(headers.get('retry-after'));
  return seconds > 0 ? seconds * 1000 : undefined;
}
