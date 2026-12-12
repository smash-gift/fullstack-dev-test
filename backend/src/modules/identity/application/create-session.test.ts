import { beforeEach, describe, expect, it } from 'vitest';
import {
  CreateSession,
  MAX_CLOCK_SKEW_MS,
  MAX_ID_TOKEN_AGE_MS,
  SESSION_TTL_MS,
} from './create-session.js';
import {
  FakeSessionCookieIssuer,
  FakeTokenVerifier,
  NOW,
  fixedClock,
  identity,
} from './testing/fakes.js';

const FOR_ACME = { requestedTenant: 'acme' };

describe('CreateSession', () => {
  let verifier: FakeTokenVerifier;
  let issuer: FakeSessionCookieIssuer;
  const build = () => new CreateSession(verifier, issuer, fixedClock());

  beforeEach(() => {
    verifier = new FakeTokenVerifier();
    issuer = new FakeSessionCookieIssuer();
    verifier.idTokens.set('tok', identity());
  });

  it('exchanges a fresh ID token for a session cookie with its expiry', async () => {
    const result = await build().execute('tok', FOR_ACME);

    expect(result).toEqual({
      ok: true,
      value: {
        sessionCookie: 'cookie-for-tok',
        expiresAt: new Date(NOW.getTime() + SESSION_TTL_MS),
        maxAgeSeconds: SESSION_TTL_MS / 1000,
      },
    });
    expect(issuer.created).toEqual([{ idToken: 'tok', ttlMs: SESSION_TTL_MS }]);
  });

  it('keeps the session within the range Firebase accepts (5 minutes to 14 days)', () => {
    expect(SESSION_TTL_MS).toBeGreaterThanOrEqual(5 * 60_000);
    expect(SESSION_TTL_MS).toBeLessThanOrEqual(14 * 24 * 3_600_000);
  });

  it('is unauthenticated for an invalid ID token and creates nothing', async () => {
    expect(await build().execute('nope', FOR_ACME)).toEqual({
      ok: false,
      error: { code: 'unauthenticated' },
    });
    expect(issuer.created).toEqual([]);
  });

  it.each([undefined, 3, '', 'Bad Tenant'])(
    'refuses an ID token whose tenantId claim is %j',
    async (tenantClaim) => {
      verifier.idTokens.set('tok', identity({ tenantClaim }));
      expect(await build().execute('tok', FOR_ACME)).toEqual({
        ok: false,
        error: { code: 'forbidden', reason: 'tenant-claim-invalid' },
      });
      expect(issuer.created).toEqual([]);
    },
  );

  it('refuses a subdomain that differs from the claim and never mints a cookie', async () => {
    expect(await build().execute('tok', { requestedTenant: 'globex' })).toEqual({
      ok: false,
      error: { code: 'forbidden', reason: 'tenant-mismatch' },
    });
    expect(issuer.created).toEqual([]);
  });

  it('refuses when the request carries no tenant subdomain', async () => {
    expect(await build().execute('tok', { requestedTenant: undefined })).toEqual({
      ok: false,
      error: { code: 'forbidden', reason: 'tenant-mismatch' },
    });
    expect(issuer.created).toEqual([]);
  });

  it('reports the wrong workspace before asking for a fresh sign-in', async () => {
    verifier.idTokens.set(
      'tok',
      identity({ authTime: new Date(NOW.getTime() - MAX_ID_TOKEN_AGE_MS - 1000) }),
    );
    expect(await build().execute('tok', { requestedTenant: 'globex' })).toEqual({
      ok: false,
      error: { code: 'forbidden', reason: 'tenant-mismatch' },
    });
  });

  it('keeps an invalid token unauthenticated even on a mismatching subdomain', async () => {
    expect(await build().execute('nope', { requestedTenant: 'globex' })).toEqual({
      ok: false,
      error: { code: 'unauthenticated' },
    });
  });

  it('requires a recent sign-in: a stale auth_time is refused', async () => {
    verifier.idTokens.set(
      'tok',
      identity({ authTime: new Date(NOW.getTime() - MAX_ID_TOKEN_AGE_MS - 1000) }),
    );
    expect(await build().execute('tok', FOR_ACME)).toEqual({
      ok: false,
      error: { code: 'recent-sign-in-required' },
    });
    expect(issuer.created).toEqual([]);
  });

  it.each([
    ['missing or NaN', new Date(Number.NaN)],
    ['in the future beyond the skew', new Date(NOW.getTime() + MAX_CLOCK_SKEW_MS + 1000)],
  ])('refuses an auth_time that is %s', async (_label, authTime) => {
    verifier.idTokens.set('tok', identity({ authTime }));
    expect(await build().execute('tok', FOR_ACME)).toEqual({
      ok: false,
      error: { code: 'recent-sign-in-required' },
    });
    expect(issuer.created).toEqual([]);
  });

  it('tolerates a small clock skew into the future', async () => {
    verifier.idTokens.set(
      'tok',
      identity({ authTime: new Date(NOW.getTime() + MAX_CLOCK_SKEW_MS) }),
    );
    expect((await build().execute('tok', FOR_ACME)).ok).toBe(true);
  });

  it('accepts a sign-in exactly at the window edge', async () => {
    verifier.idTokens.set(
      'tok',
      identity({ authTime: new Date(NOW.getTime() - MAX_ID_TOKEN_AGE_MS) }),
    );
    expect((await build().execute('tok', FOR_ACME)).ok).toBe(true);
  });

  it('is auth-unavailable when Firebase Auth is down (verify or create)', async () => {
    verifier.unavailable = true;
    expect(await build().execute('tok', FOR_ACME)).toEqual({
      ok: false,
      error: { code: 'auth-unavailable' },
    });
    verifier.unavailable = false;
    issuer.unavailable = true;
    expect(await build().execute('tok', FOR_ACME)).toEqual({
      ok: false,
      error: { code: 'auth-unavailable' },
    });
  });
});
