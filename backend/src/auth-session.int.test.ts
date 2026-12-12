import { randomUUID } from 'node:crypto';
import Fastify from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { systemClock } from './modules/shared/kernel/index.js';
import { envelopeErrorHandler } from './modules/shared/platform/http-error.js';
import { authPlugin } from './modules/identity/adapters/in/http/auth-plugin.js';
import { loadConfig } from './modules/shared/platform/config.js';
import { getAuthClient, getFirestoreClient } from './modules/shared/platform/firebase-admin.js';
import { FirebaseSessionCookieIssuer } from './modules/identity/adapters/out/firebase/index.js';
import { FirebaseSessionCookieVerifier } from './modules/identity/adapters/out/firebase/index.js';
import { AuthenticateRequest, CreateSession, EndSession } from './modules/identity/index.js';
import { FirestoreTenantRepository } from './modules/tenancy/adapters/out/firestore/index.js';
import { aTenant } from './modules/tenancy/domain/testing/index.js';
import { GetTenant } from './modules/tenancy/index.js';

// Composition-level test (wires identity + tenancy adapters like app.ts will), hence outside any
// module: adapters/out may not import use cases, and modules may not deep-import each other.
// Runs under `firebase emulators:exec` (see `npm run test:integration`). The Auth emulator
// accepts unsigned tokens; here we still get real ones through the sign-in REST endpoint.
const config = loadConfig();
const auth = getAuthClient(config);
const tenants = new FirestoreTenantRepository({ db: getFirestoreClient(config) });
const verifier = new FirebaseSessionCookieVerifier(auth);
const issuer = new FirebaseSessionCookieIssuer(auth);
const createSession = new CreateSession(verifier, issuer, systemClock);
const endSession = new EndSession(verifier, issuer);
const authenticate = new AuthenticateRequest(verifier, new GetTenant(tenants));

const emulatorHost = process.env.FIREBASE_AUTH_EMULATOR_HOST ?? '127.0.0.1:9099';
const PASSWORD = `pw-${randomUUID()}`;
const created: string[] = [];
const ACME = { requestedTenant: 'acme' };

async function newUser(claims: object | null): Promise<{ uid: string; email: string }> {
  const email = `${randomUUID()}@example.test`;
  const user = await auth.createUser({ email, password: PASSWORD, emailVerified: true });
  created.push(user.uid);
  if (claims !== null) await auth.setCustomUserClaims(user.uid, claims);
  return { uid: user.uid, email };
}

// Claims are baked into the ID token at sign-in, so sign in AFTER setting them.
async function signIn(email: string): Promise<string> {
  const response = await fetch(
    `http://${emulatorHost}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=any`,
    {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email, password: PASSWORD, returnSecureToken: true }),
    },
  );
  if (!response.ok) throw new Error(`sign-in failed with HTTP ${String(response.status)}`);
  const body = (await response.json()) as { idToken: string };
  return body.idToken;
}

// The emulator does not check token signatures, so these tests prove what it does check: token
// type (issuer/audience), revocation and claims, not signature validation.
describe('Firebase session cookies x Auth emulator', () => {
  beforeAll(async () => {
    await tenants.save(aTenant());
  });
  afterAll(async () => {
    await Promise.all(created.map((uid) => auth.deleteUser(uid)));
  });

  it('ID token -> session cookie -> verified TenantContext for acme', async () => {
    const { uid, email } = await newUser({ tenantId: 'acme' });
    const idToken = await signIn(email);

    const session = await createSession.execute(idToken, ACME);
    expect(session.ok).toBe(true);
    if (!session.ok) return;
    expect(session.value.sessionCookie).not.toBe(idToken);

    const context = await authenticate.execute(session.value.sessionCookie);
    expect(context.ok).toBe(true);
    if (!context.ok) return;
    expect(context.value.userId).toBe(uid);
    expect(context.value.tenant.id.value).toBe('acme');
    expect(context.value.tenant.monthlyQuota).toBe(50);
  });

  it('refuses to create a session for an ID token without a tenantId claim', async () => {
    const { email } = await newUser(null);
    const result = await createSession.execute(await signIn(email), ACME);
    expect(result).toEqual({
      ok: false,
      error: { code: 'forbidden', reason: 'tenant-claim-invalid' },
    });
  });

  it('refuses to create a session when the subdomain is another tenant', async () => {
    const { email } = await newUser({ tenantId: 'acme' });
    const result = await createSession.execute(await signIn(email), { requestedTenant: 'globex' });
    expect(result).toEqual({
      ok: false,
      error: { code: 'forbidden', reason: 'tenant-mismatch' },
    });
  });

  it('refuses a malformed ID token and a malformed cookie as unauthenticated (not unavailable)', async () => {
    expect(await createSession.execute('not-a-jwt', ACME)).toEqual({
      ok: false,
      error: { code: 'unauthenticated' },
    });
    expect(await authenticate.execute('not-a-cookie')).toEqual({
      ok: false,
      error: { code: 'unauthenticated' },
    });
  });

  it('is forbidden for a user whose tenant does not exist', async () => {
    const { email } = await newUser({ tenantId: 'ghost-tenant' });
    const session = await createSession.execute(await signIn(email), {
      requestedTenant: 'ghost-tenant',
    });
    expect(session.ok).toBe(true);
    if (!session.ok) return;
    expect(await authenticate.execute(session.value.sessionCookie)).toEqual({
      ok: false,
      error: { code: 'forbidden', reason: 'tenant-not-found' },
    });
  });

  it('logout revokes the session on verification (checkRevoked)', async () => {
    const { email } = await newUser({ tenantId: 'acme' });
    const session = await createSession.execute(await signIn(email), ACME);
    if (!session.ok) throw new Error('session expected');
    const cookie = session.value.sessionCookie;
    expect((await authenticate.execute(cookie)).ok).toBe(true);

    // Revocation time has one-second resolution (tokensValidAfterTime): a cookie minted in the
    // same second as the logout would still pass. Real Firebase behaves the same.
    await new Promise((resolve) => setTimeout(resolve, 1100));
    expect((await endSession.execute(cookie)).ok).toBe(true);

    expect(await authenticate.execute(cookie)).toEqual({
      ok: false,
      error: { code: 'unauthenticated' },
    });
  });

  it('a disabled user is unauthenticated, not unavailable', async () => {
    const { uid, email } = await newUser({ tenantId: 'acme' });
    const session = await createSession.execute(await signIn(email), ACME);
    if (!session.ok) throw new Error('session expected');
    await auth.updateUser(uid, { disabled: true });
    const result = await authenticate.execute(session.value.sessionCookie);
    expect(result).toEqual({ ok: false, error: { code: 'unauthenticated' } });
  });

  it('does not accept one token type in place of the other', async () => {
    const { email } = await newUser({ tenantId: 'acme' });
    const idToken = await signIn(email);
    const session = await createSession.execute(idToken, ACME);
    if (!session.ok) throw new Error('session expected');

    expect(await authenticate.execute(idToken)).toEqual({
      ok: false,
      error: { code: 'unauthenticated' },
    });
    expect(await createSession.execute(session.value.sessionCookie, ACME)).toEqual({
      ok: false,
      error: { code: 'unauthenticated' },
    });
  });

  // The auth plugin end to end: a real session cookie from the emulator, the real use case, the
  // host header the BFF forwards.
  it('auth plugin: 200 for host acme.localhost and 403 for globex.localhost, same cookie', async () => {
    const { email } = await newUser({ tenantId: 'acme' });
    const session = await createSession.execute(await signIn(email), ACME);
    if (!session.ok) throw new Error('could not create the session');
    const app = Fastify();
    try {
      app.setErrorHandler(envelopeErrorHandler);
      await app.register(authPlugin, { authenticate });
      app.get('/v1/protected', (request) => ({ tenantId: request.tenantContext?.tenant.id.value }));
      const call = (host: string) =>
        app.inject({
          method: 'GET',
          url: '/v1/protected',
          headers: {
            authorization: `Bearer ${session.value.sessionCookie}`,
            'x-forwarded-host': host,
          },
        });
      const allowed = await call('acme.localhost');
      expect(allowed.statusCode).toBe(200);
      expect(allowed.json()).toEqual({ tenantId: 'acme' });
      expect((await call('globex.localhost')).statusCode).toBe(403);
    } finally {
      await app.close();
    }
  });
});
