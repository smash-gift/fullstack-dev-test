import { describe, expect, it } from 'vitest';
import { AuthUnavailableError } from '../../../application/ports/auth-unavailable.js';
import { FirebaseSessionCookieIssuer } from './firebase-session-cookie-issuer.js';
import { FirebaseSessionCookieVerifier } from './firebase-session-cookie-verifier.js';

const failing = (code: string | undefined) =>
  Object.assign(new Error('provider said token=SECRET-TOKEN'), code ? { code } : {});
const reject = (error: Error) => () => Promise.reject(error);

describe('Firebase adapters error mapping', () => {
  it.each([
    'auth/id-token-expired',
    'auth/id-token-revoked',
    'auth/session-cookie-expired',
    'auth/session-cookie-revoked',
    'auth/invalid-id-token',
    'auth/argument-error',
    'auth/user-disabled',
  ])('treats %s as a rejected credential (401), not an outage', async (code) => {
    const verifier = new FirebaseSessionCookieVerifier({
      verifyIdToken: reject(failing(code)),
      verifySessionCookie: reject(failing(code)),
    });
    expect(await verifier.verifyIdToken('t')).toEqual({
      ok: false,
      error: { code: 'token-invalid' },
    });
    expect(await verifier.verifySessionCookie('c')).toEqual({
      ok: false,
      error: { code: 'token-invalid' },
    });
  });

  it.each(['app/network-error', 'auth/internal-error', 'auth/service-unavailable', undefined])(
    'fails closed with AuthUnavailableError for code %s, hiding the cause',
    async (code) => {
      const verifier = new FirebaseSessionCookieVerifier({
        verifyIdToken: reject(failing(code)),
        verifySessionCookie: reject(failing(code)),
      });
      const error = await verifier.verifySessionCookie('c').catch((e: unknown) => e);
      expect(error).toBeInstanceOf(AuthUnavailableError);
      expect((error as Error).message).not.toContain('SECRET-TOKEN');
      await expect(verifier.verifyIdToken('t')).rejects.toBeInstanceOf(AuthUnavailableError);
    },
  );

  // Server-side problems that must not be blamed on the user's token.
  it.each([
    ['auth/invalid-credential', 'bad service credential'],
    ['auth/argument-error', 'Error fetching public keys for Google certs: timeout'],
  ])('treats %s (%s) as an outage, not a bad token', async (code, message) => {
    const error = Object.assign(new Error(message), { code });
    const verifier = new FirebaseSessionCookieVerifier({
      verifyIdToken: reject(error),
      verifySessionCookie: reject(error),
    });
    await expect(verifier.verifySessionCookie('c')).rejects.toBeInstanceOf(AuthUnavailableError);
    await expect(verifier.verifyIdToken('t')).rejects.toBeInstanceOf(AuthUnavailableError);
  });

  it('keeps only the name and code of the cause on the unavailable error', async () => {
    const verifier = new FirebaseSessionCookieVerifier({
      verifyIdToken: reject(failing('app/network-error')),
      verifySessionCookie: reject(failing('app/network-error')),
    });
    const error = (await verifier
      .verifyIdToken('t')
      .catch((e: unknown) => e)) as AuthUnavailableError;
    expect(error.cause).toEqual({ name: 'Error', code: 'app/network-error' });
  });

  it('the issuer maps rejection, outage and revoke failures the same way', async () => {
    const issuer = new FirebaseSessionCookieIssuer({
      createSessionCookie: reject(failing('auth/invalid-id-token')),
      revokeRefreshTokens: reject(failing('auth/internal-error')),
    });
    expect(await issuer.createSessionCookie('t', 1000)).toEqual({
      ok: false,
      error: { code: 'token-invalid' },
    });
    await expect(issuer.revokeSessions('u')).rejects.toBeInstanceOf(AuthUnavailableError);

    const down = new FirebaseSessionCookieIssuer({
      createSessionCookie: reject(failing('app/network-error')),
      revokeRefreshTokens: () => Promise.resolve(),
    });
    await expect(down.createSessionCookie('t', 1000)).rejects.toBeInstanceOf(AuthUnavailableError);
  });
});
