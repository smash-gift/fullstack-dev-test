import type { Result } from '../../../shared/kernel/index.js';
import type { TokenRejected } from './token-verifier.js';

// Rejects with AuthUnavailableError when Firebase Auth cannot answer.
export interface SessionCookieIssuer {
  createSessionCookie(idToken: string, ttlMs: number): Promise<Result<string, TokenRejected>>;
  // Invalidates every session cookie and refresh token issued to the user before now.
  revokeSessions(uid: string): Promise<void>;
}
