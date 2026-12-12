import type { Auth, DecodedIdToken } from 'firebase-admin/auth';
import { err, ok } from '../../../../shared/kernel/index.js';
import type { Result } from '../../../../shared/kernel/index.js';
import type {
  TokenRejected,
  TokenVerifier,
  VerifiedIdentity,
} from '../../../application/ports/token-verifier.js';
import { isRejectedCredential, toUnavailable } from './firebase-errors.js';

// A fresh object per rejection: results are plain values and must not share mutable state.
const rejected = (): Result<never, TokenRejected> => err({ code: 'token-invalid' });

const toIdentity = (decoded: DecodedIdToken): VerifiedIdentity => ({
  uid: decoded.uid,
  tenantClaim: decoded.tenantId,
  authTime: new Date(decoded.auth_time * 1000),
});

// The Auth client is injected: firebase-admin is only imported by value in shared/platform.
export class FirebaseSessionCookieVerifier implements TokenVerifier {
  constructor(private readonly auth: Pick<Auth, 'verifyIdToken' | 'verifySessionCookie'>) {}

  async verifyIdToken(idToken: string): Promise<Result<VerifiedIdentity, TokenRejected>> {
    try {
      return ok(toIdentity(await this.auth.verifyIdToken(idToken, true)));
    } catch (error) {
      if (isRejectedCredential(error)) return rejected();
      throw toUnavailable(error);
    }
  }

  async verifySessionCookie(cookie: string): Promise<Result<VerifiedIdentity, TokenRejected>> {
    try {
      // checkRevoked = true: costs one extra Auth lookup per request, but it is what makes logout
      // (and a disabled user) take effect on every replica immediately instead of at cookie expiry.
      return ok(toIdentity(await this.auth.verifySessionCookie(cookie, true)));
    } catch (error) {
      if (isRejectedCredential(error)) return rejected();
      throw toUnavailable(error);
    }
  }
}
