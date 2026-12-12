import 'server-only';

// What the browser is told for each code. The text is fixed on purpose: upstream messages can echo
// tenant names, provider output or stack fragments, so they are never relayed (the code is enough
// for the UI to branch on, the message is for humans).
const MESSAGES: Readonly<Record<string, string>> = {
  VALIDATION_ERROR: 'The request is not valid. Please check it and try again.',
  UNAUTHORIZED: 'Your session is missing or has expired. Please sign in again.',
  RECENT_SIGN_IN_REQUIRED: 'Please sign in again to continue.',
  FORBIDDEN: 'You are not allowed to do this.',
  ORIGIN_MISMATCH: 'The request origin could not be verified.',
  TENANT_INACTIVE: 'This workspace is not active.',
  QUOTA_EXCEEDED: 'The usage quota has been reached. Please try again later.',
  RATE_LIMITED: 'Too many requests. Please slow down and try again shortly.',
  PAYLOAD_TOO_LARGE: 'The request is too large.',
  UNSUPPORTED_MEDIA_TYPE: 'The request must be sent as JSON.',
  AUTH_UNAVAILABLE: 'Sign-in is temporarily unavailable. Please try again shortly.',
  GATEWAY_TIMEOUT: 'The service took too long to answer. Please try again.',
  UPSTREAM_ERROR: 'The service could not complete the request. Please try again.',
  INTERNAL_ERROR: 'Something went wrong on our side. Please try again.',
};

const DEFAULT_MESSAGE = 'Something went wrong. Please try again.';

export const messageFor = (code: string): string => MESSAGES[code] ?? DEFAULT_MESSAGE;

export interface BffErrorOptions {
  /** Upstream request id, only if it is a short safe token (callers validate). */
  readonly requestId?: string;
  /** Delta-seconds, already validated. */
  readonly retryAfter?: string;
  /** Name (never message or stack) of the underlying failure, for the server log only. */
  readonly causeName?: string;
  /** Ask the response to expire the session cookie (stale or revoked session). */
  readonly clearSession?: boolean;
}

/** An error whose status, code and (fixed) message are safe to show the browser. */
export class BffError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    readonly options: BffErrorOptions = {},
  ) {
    super(messageFor(code));
    this.name = 'BffError';
  }

  withRequestId(requestId: string): BffError {
    return new BffError(this.status, this.code, { ...this.options, requestId });
  }

  withSessionCleared(): BffError {
    return new BffError(this.status, this.code, { ...this.options, clearSession: true });
  }
}
