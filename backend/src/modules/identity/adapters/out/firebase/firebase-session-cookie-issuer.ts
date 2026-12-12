import type { Auth } from 'firebase-admin/auth';
import { err, ok } from '../../../../shared/kernel/index.js';
import type { Result } from '../../../../shared/kernel/index.js';
import type { SessionCookieIssuer } from '../../../application/ports/session-cookie-issuer.js';
import type { TokenRejected } from '../../../application/ports/token-verifier.js';
import { isRejectedCredential, toUnavailable } from './firebase-errors.js';

export class FirebaseSessionCookieIssuer implements SessionCookieIssuer {
  constructor(private readonly auth: Pick<Auth, 'createSessionCookie' | 'revokeRefreshTokens'>) {}

  async createSessionCookie(
    idToken: string,
    ttlMs: number,
  ): Promise<Result<string, TokenRejected>> {
    try {
      return ok(await this.auth.createSessionCookie(idToken, { expiresIn: ttlMs }));
    } catch (error) {
      if (isRejectedCredential(error)) return err({ code: 'token-invalid' });
      throw toUnavailable(error);
    }
  }

  async revokeSessions(uid: string): Promise<void> {
    try {
      await this.auth.revokeRefreshTokens(uid);
    } catch (error) {
      throw toUnavailable(error);
    }
  }
}
