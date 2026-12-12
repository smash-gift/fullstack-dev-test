import { AuthUnavailableError, causeOf } from '../../../application/ports/auth-unavailable.js';

// Codes meaning "this credential is no good" (the caller's problem -> 401), as opposed to "Auth
// could not answer" (ours -> 503). It is an ALLOWLIST: an unknown code must fail closed as
// unavailable rather than be treated as a verdict about the token.
// auth/argument-error covers a malformed token and also e.g. a wrong audience or project id; those
// stay 401 BY DESIGN (from here they are indistinguishable from a forged token). The one case we
// can tell apart is the SDK failing to download Google's public keys: that is our outage.
// auth/invalid-credential is NOT here: it means OUR service credential/project is wrong (503).
const PUBLIC_KEY_FETCH_FAILURE = /public key|fetching/i;

const REJECTED_CODES = new Set([
  'auth/argument-error',
  'auth/invalid-id-token',
  'auth/id-token-expired',
  'auth/id-token-revoked',
  'auth/invalid-session-cookie',
  'auth/session-cookie-expired',
  'auth/session-cookie-revoked',
  'auth/user-disabled',
  'auth/user-not-found',
]);

const codeOf = (error: unknown): string | undefined => {
  const code = (error as { code?: unknown } | null)?.code;
  return typeof code === 'string' ? code : undefined;
};

export const isRejectedCredential = (error: unknown): boolean => {
  const code = codeOf(error);
  if (code === undefined || !REJECTED_CODES.has(code)) return false;
  return !(code === 'auth/argument-error' && PUBLIC_KEY_FETCH_FAILURE.test(messageOf(error)));
};

const messageOf = (error: unknown): string => (error instanceof Error ? error.message : '');

// Only name and code of the original error are kept: provider messages can quote the token or cookie.
export const toUnavailable = (error: unknown): AuthUnavailableError =>
  new AuthUnavailableError(causeOf(error));
