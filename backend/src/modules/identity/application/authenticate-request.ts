import { TenantId, err, ok } from '../../shared/kernel/index.js';
import type { Result, TenantContext } from '../../shared/kernel/index.js';
import type { GetTenant } from '../../tenancy/index.js';
import type { FailureCause } from './ports/auth-unavailable.js';
import type { AuthFailure } from './auth-failure.js';
import { AuthUnavailableError, causeOf } from './ports/auth-unavailable.js';
import type { TokenVerifier } from './ports/token-verifier.js';

const isProgrammingError = (error: unknown): boolean =>
  error instanceof TypeError ||
  error instanceof RangeError ||
  error instanceof ReferenceError ||
  error instanceof SyntaxError;

const unavailable = (cause: FailureCause | undefined) =>
  err<AuthFailure>(
    cause === undefined ? { code: 'auth-unavailable' } : { code: 'auth-unavailable', cause },
  );

// Session cookie -> TenantContext. Stateless: any replica can answer, nothing is kept between
// requests. The tenant comes ONLY from the verified cookie's claim, never from the request.
// Matching that claim against the subdomain is the auth plugin's job (3.3).
export class AuthenticateRequest {
  constructor(
    private readonly tokens: TokenVerifier,
    private readonly getTenant: Pick<GetTenant, 'execute'>,
  ) {}

  async execute(sessionCookie: string | undefined): Promise<Result<TenantContext, AuthFailure>> {
    if (sessionCookie === undefined || sessionCookie === '') {
      return err({ code: 'unauthenticated' });
    }
    let verified;
    try {
      verified = await this.tokens.verifySessionCookie(sessionCookie);
    } catch (error) {
      // Only the provider-down signal means 503; anything else is a bug and must surface as 500.
      if (error instanceof AuthUnavailableError) return unavailable(error.cause);
      throw error;
    }
    if (!verified.ok) return err({ code: 'unauthenticated' });

    const tenantId = TenantId.create(verified.value.tenantClaim);
    if (!tenantId.ok) return err({ code: 'forbidden', reason: 'tenant-claim-invalid' });

    let found;
    try {
      found = await this.getTenant.execute(tenantId.value);
    } catch (error) {
      // Without the tenant record we cannot tell active from inactive: fail closed. Programming
      // errors are not an outage though: they surface as 500 instead of hiding behind a 503.
      if (error instanceof AuthUnavailableError) return unavailable(error.cause);
      if (isProgrammingError(error)) throw error;
      return unavailable(causeOf(error));
    }
    if (!found.ok) {
      return err({
        code: 'forbidden',
        reason:
          found.error.code === 'tenant-not-found' ? 'tenant-not-found' : 'tenant-record-invalid',
      });
    }
    const tenant = found.value;
    if (!tenant.isActive()) return err({ code: 'forbidden', reason: 'tenant-inactive' });

    return ok({
      userId: verified.value.uid,
      tenant: {
        id: tenant.id,
        configVersion: tenant.configVersion,
        brandVoice: tenant.brandVoice.value,
        tone: tenant.defaultTone.value,
        monthlyQuota: tenant.monthlyQuota,
      },
    });
  }
}
