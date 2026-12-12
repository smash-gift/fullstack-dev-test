// Public API of the `identity` module: only domain and application are exported.
export { AuthenticateRequest } from './application/authenticate-request.js';
export {
  CreateSession,
  MAX_CLOCK_SKEW_MS,
  MAX_ID_TOKEN_AGE_MS,
  SESSION_TTL_MS,
} from './application/create-session.js';
export type { CreatedSession, CreateSessionFailure } from './application/create-session.js';
export { EndSession } from './application/end-session.js';
export type { AuthFailure, ForbiddenReason } from './application/auth-failure.js';
export { AuthUnavailableError } from './application/ports/auth-unavailable.js';
export type { FailureCause } from './application/ports/auth-unavailable.js';
export type {
  TokenRejected,
  TokenVerifier,
  VerifiedIdentity,
} from './application/ports/token-verifier.js';
export type { SessionCookieIssuer } from './application/ports/session-cookie-issuer.js';
