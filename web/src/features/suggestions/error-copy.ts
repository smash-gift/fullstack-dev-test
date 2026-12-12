import { ApiError } from '../../shared/lib/api-client';

const COPY = {
  invalid: 'Please check the occasion and relationship and try again.',
  signInAgain: 'Please sign in again.',
  inactive: 'This workspace is not active.',
  unverified: 'We could not verify this request. Reload the page and try again.',
  limit: 'You have reached the suggestion limit for now. Please try again later.',
  unavailable: 'Suggestions are temporarily unavailable. Try again shortly.',
  slow: 'This took too long. Please try again.',
  network: 'We could not reach the server. Check your connection and try again.',
  generic: 'Something went wrong. Please try again.',
} as const;

// Fixed table keyed by code: the server `message` is never rendered (see ApiError).
const BY_CODE: Readonly<Record<string, string>> = {
  VALIDATION_ERROR: COPY.invalid,
  UNAUTHORIZED: COPY.signInAgain,
  FORBIDDEN: COPY.signInAgain,
  TENANT_INACTIVE: COPY.inactive,
  ORIGIN_MISMATCH: COPY.unverified,
  QUOTA_EXCEEDED: COPY.limit,
  RATE_LIMITED: COPY.limit,
  AUTH_UNAVAILABLE: COPY.unavailable,
  UPSTREAM_ERROR: COPY.unavailable,
  GATEWAY_TIMEOUT: COPY.slow,
  TIMEOUT: COPY.slow,
  NETWORK_ERROR: COPY.network,
};

export function suggestionsErrorMessage(error: unknown): string {
  return error instanceof ApiError ? (BY_CODE[error.code] ?? COPY.generic) : COPY.generic;
}

/** The session is gone (401) or belongs to another workspace (403): back to sign-in. */
export function isSessionLost(error: unknown): error is ApiError {
  return error instanceof ApiError && (error.code === 'UNAUTHORIZED' || error.code === 'FORBIDDEN');
}
