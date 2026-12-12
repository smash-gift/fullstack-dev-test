import { err, ok } from '../../shared/kernel/index.js';
import type { Result } from '../../shared/kernel/index.js';
import type { AuthFailure } from './auth-failure.js';
import type { SessionCookieIssuer } from './ports/session-cookie-issuer.js';
import { AuthUnavailableError } from './ports/auth-unavailable.js';
import type { TokenVerifier } from './ports/token-verifier.js';

// Logout = revoke the user's refresh tokens. Sessions are stateless, so this is the only way to
// end one before it expires: verification checks revocation, hence every replica rejects the
// cookie afterwards. It signs the user out everywhere (all devices), which is the safe default.
export class EndSession {
  constructor(
    private readonly tokens: TokenVerifier,
    private readonly issuer: SessionCookieIssuer,
  ) {}

  async execute(sessionCookie: string | undefined): Promise<Result<void, AuthFailure>> {
    if (sessionCookie === undefined || sessionCookie === '') {
      return err({ code: 'unauthenticated' });
    }
    try {
      const verified = await this.tokens.verifySessionCookie(sessionCookie);
      if (!verified.ok) return err({ code: 'unauthenticated' });
      await this.issuer.revokeSessions(verified.value.uid);
      return ok(undefined);
    } catch (error) {
      if (error instanceof AuthUnavailableError) {
        return err(
          error.cause === undefined
            ? { code: 'auth-unavailable' }
            : { code: 'auth-unavailable', cause: error.cause },
        );
      }
      throw error;
    }
  }
}
