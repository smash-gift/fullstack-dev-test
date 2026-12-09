import { ValidationError } from '../../../shared/errors/validation.error.js';
import { UnauthenticatedError } from '../../auth/domain/unauthenticated.error.js';
import { RateLimitedError } from '../../rate-limit/domain/rate-limited.error.js';
import type { ApiError } from './contract.types.js';
import type { HttpReply } from './http.types.js';

const GENERIC_MESSAGE = 'Something went wrong. Try again later.';

// Only these errors have messages written for the client; any other one may
// carry internals.
export function toHttpResponse(
  error: unknown,
  requestId: string,
): HttpReply<ApiError> {
  if (error instanceof ValidationError) {
    return errorReply(400, 'INVALID_INPUT', error.message, requestId);
  }
  if (error instanceof UnauthenticatedError) {
    return errorReply(401, 'UNAUTHENTICATED', error.message, requestId);
  }
  if (error instanceof RateLimitedError) {
    return errorReply(429, 'RATE_LIMITED', error.message, requestId, {
      'Retry-After': String(error.retryAfterSeconds),
    });
  }
  return errorReply(500, 'INTERNAL_ERROR', GENERIC_MESSAGE, requestId);
}

export function errorReply(
  status: number,
  code: ApiError['error']['code'],
  message: string,
  requestId: string,
  headers: Record<string, string> = {},
): HttpReply<ApiError> {
  return { status, headers, body: { error: { code, message }, requestId } };
}
