import type { Result } from '../../../shared/kernel/index.js';

// What Firebase vouches for, nothing more. The tenant claim stays `unknown` here: it is custom
// data an operator wrote, so the use cases validate it (TenantId) instead of trusting a cast.
export interface VerifiedIdentity {
  readonly uid: string;
  readonly tenantClaim: unknown;
  // When the user actually signed in (auth_time), not when the token was minted: token refresh
  // keeps auth_time, which is what makes it the right "recent sign-in" signal.
  readonly authTime: Date;
}

// An expected rejection (malformed, expired, revoked, disabled user...). Deliberately carries no
// detail: the reason must not reach the client or a log line, and callers act the same on all.
export interface TokenRejected {
  readonly code: 'token-invalid';
}

export interface TokenVerifier {
  verifyIdToken(idToken: string): Promise<Result<VerifiedIdentity, TokenRejected>>;
  // Also checks revocation, so a logout takes effect on every replica at once.
  // Rejects with AuthUnavailableError when Firebase Auth cannot answer.
  verifySessionCookie(cookie: string): Promise<Result<VerifiedIdentity, TokenRejected>>;
}
