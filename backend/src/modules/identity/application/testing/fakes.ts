// Test-only doubles (not exported by the module).
import { TenantId, err, ok } from '../../../shared/kernel/index.js';
import type { Clock, Result } from '../../../shared/kernel/index.js';
import { Tenant } from '../../../tenancy/index.js';
import type { TenantRecordInvalid, TenantRepository } from '../../../tenancy/index.js';
import { AuthUnavailableError } from '../ports/auth-unavailable.js';
import type { TokenRejected, TokenVerifier, VerifiedIdentity } from '../ports/token-verifier.js';
import type { SessionCookieIssuer } from '../ports/session-cookie-issuer.js';

export const NOW = new Date('2026-12-11T12:00:00Z');
export const fixedClock = (now: Date = NOW): Clock => ({ now: () => now });

export const identity = (overrides: Partial<VerifiedIdentity> = {}): VerifiedIdentity => ({
  uid: 'user-1',
  tenantClaim: 'acme',
  authTime: new Date(NOW.getTime() - 60_000),
  ...overrides,
});

// Tokens/cookies are looked up by value; anything unknown is rejected like Firebase would.
export class FakeTokenVerifier implements TokenVerifier {
  readonly idTokens = new Map<string, VerifiedIdentity>();
  readonly cookies = new Map<string, VerifiedIdentity>();
  unavailable = false;

  // eslint-disable-next-line @typescript-eslint/require-await -- mirrors the async port
  async verifyIdToken(idToken: string): Promise<Result<VerifiedIdentity, TokenRejected>> {
    return this.lookup(this.idTokens, idToken);
  }

  // eslint-disable-next-line @typescript-eslint/require-await -- mirrors the async port
  async verifySessionCookie(cookie: string): Promise<Result<VerifiedIdentity, TokenRejected>> {
    return this.lookup(this.cookies, cookie);
  }

  private lookup(
    store: Map<string, VerifiedIdentity>,
    key: string,
  ): Result<VerifiedIdentity, TokenRejected> {
    if (this.unavailable) throw new AuthUnavailableError();
    const found = store.get(key);
    return found === undefined ? err({ code: 'token-invalid' }) : ok(found);
  }
}

export class FakeSessionCookieIssuer implements SessionCookieIssuer {
  readonly created: { idToken: string; ttlMs: number }[] = [];
  readonly revoked: string[] = [];
  unavailable = false;

  // eslint-disable-next-line @typescript-eslint/require-await -- mirrors the async port
  async createSessionCookie(
    idToken: string,
    ttlMs: number,
  ): Promise<Result<string, TokenRejected>> {
    if (this.unavailable) throw new AuthUnavailableError();
    this.created.push({ idToken, ttlMs });
    return ok(`cookie-for-${idToken}`);
  }

  // eslint-disable-next-line @typescript-eslint/require-await -- mirrors the async port
  async revokeSessions(uid: string): Promise<void> {
    if (this.unavailable) throw new AuthUnavailableError();
    this.revoked.push(uid);
  }
}

// Built through the tenancy PUBLIC API only (modules may not reach into each other's internals).
// The version rule is injected into the domain, so a constant stands in for the real hash.
export const aTenant = (overrides: { status?: string } = {}): Tenant => {
  const created = Tenant.create(
    {
      id: unwrapOk(TenantId.create('acme')),
      name: 'Acme Gifts',
      status: overrides.status ?? 'active',
      brandVoice: 'Friendly and warm.',
      defaultTone: 'warm',
      defaultLocale: 'en',
      monthlyQuota: 50,
    },
    () => '0123456789abcdef',
  );
  return unwrapOk(created);
};

function unwrapOk<T, E>(result: Result<T, E>): T {
  if (!result.ok) throw new Error('expected ok in test fixture');
  return result.value;
}

export class FakeTenantRepository implements TenantRepository {
  private readonly tenants = new Map<string, Tenant>();
  private readonly invalid = new Set<string>();
  failure: Error | undefined;

  put(tenant: Tenant): void {
    this.tenants.set(tenant.id.value, tenant);
  }

  markInvalid(tenantId: string): void {
    this.invalid.add(tenantId);
  }

  // eslint-disable-next-line @typescript-eslint/require-await -- mirrors the async port
  async findById(tenantId: TenantId): Promise<Result<Tenant | undefined, TenantRecordInvalid>> {
    if (this.failure) throw this.failure;
    if (this.invalid.has(tenantId.value)) {
      return err({ code: 'tenant-record-invalid', tenantId: tenantId.value, reason: 'test' });
    }
    return ok(this.tenants.get(tenantId.value));
  }

  async save(tenant: Tenant): Promise<void> {
    this.put(tenant);
    await Promise.resolve();
  }
}
