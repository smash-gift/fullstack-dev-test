import { TenantId, err, ok } from '../../shared/kernel/index.js';
import type { Clock, Result } from '../../shared/kernel/index.js';
import type { AuthFailure } from './auth-failure.js';
import type { SessionCookieIssuer } from './ports/session-cookie-issuer.js';
import { AuthUnavailableError } from './ports/auth-unavailable.js';
import type { TokenVerifier } from './ports/token-verifier.js';

// 5 days: long enough that a demo user is not thrown out mid-task, short enough to bound a stolen
// cookie. Firebase accepts 5 minutes to 14 days.
export const SESSION_TTL_MS = 5 * 24 * 60 * 60 * 1000;
// Standard Firebase guidance: only mint a long-lived session from a fresh sign-in, so a leaked
// ID token (valid 1 h) cannot be traded for a 5-day session.
export const MAX_ID_TOKEN_AGE_MS = 5 * 60 * 1000;
// An auth_time slightly ahead of our clock is normal drift between machines; further is forged or broken.
export const MAX_CLOCK_SKEW_MS = 60 * 1000;

export interface CreatedSession {
  readonly sessionCookie: string;
  readonly expiresAt: Date;
  readonly maxAgeSeconds: number;
}

export type CreateSessionFailure = AuthFailure | { readonly code: 'recent-sign-in-required' };

export class CreateSession {
  constructor(
    private readonly tokens: TokenVerifier,
    private readonly issuer: SessionCookieIssuer,
    private readonly clock: Clock,
  ) {}

  // `requestedTenant` is the subdomain slug the browser used (undefined when absent). It is never
  // a source of tenant: it only has to AGREE with the verified claim.
  async execute(
    idToken: string,
    { requestedTenant }: { readonly requestedTenant: string | undefined },
  ): Promise<Result<CreatedSession, CreateSessionFailure>> {
    try {
      const verified = await this.tokens.verifyIdToken(idToken);
      if (!verified.ok) return err({ code: 'unauthenticated' });

      // Claim SHAPE only: a session for a tenant-less identity would only produce 403s later.
      // Whether the tenant exists and is active is checked on every request (AuthenticateRequest),
      // so there is deliberately no tenant lookup here.
      const claim = TenantId.create(verified.value.tenantClaim);
      if (!claim.ok) {
        return err({ code: 'forbidden', reason: 'tenant-claim-invalid' });
      }
      // Before the freshness check on purpose: a globex user on acme.localhost must hear "wrong
      // workspace", not "sign in again" (re-signing in would fail the same way). Also before the
      // cookie is minted, so no session ever exists for a workspace the claim does not own.
      if (requestedTenant !== claim.value.value) {
        return err({ code: 'forbidden', reason: 'tenant-mismatch' });
      }
      const now = this.clock.now();
      // A missing auth_time arrives as an Invalid Date (NaN): without the finite check every
      // comparison with NaN is false and the freshness rule would be silently skipped.
      const ageMs = now.getTime() - verified.value.authTime.getTime();
      if (!Number.isFinite(ageMs) || ageMs > MAX_ID_TOKEN_AGE_MS || ageMs < -MAX_CLOCK_SKEW_MS) {
        return err({ code: 'recent-sign-in-required' });
      }

      const cookie = await this.issuer.createSessionCookie(idToken, SESSION_TTL_MS);
      if (!cookie.ok) return err({ code: 'unauthenticated' });
      return ok({
        sessionCookie: cookie.value,
        expiresAt: new Date(now.getTime() + SESSION_TTL_MS),
        maxAgeSeconds: SESSION_TTL_MS / 1000,
      });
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
