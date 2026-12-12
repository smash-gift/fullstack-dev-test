import { beforeEach, describe, expect, it } from 'vitest';
import { EndSession } from './end-session.js';
import { FakeSessionCookieIssuer, FakeTokenVerifier, identity } from './testing/fakes.js';

describe('EndSession', () => {
  let verifier: FakeTokenVerifier;
  let issuer: FakeSessionCookieIssuer;
  const build = () => new EndSession(verifier, issuer);

  beforeEach(() => {
    verifier = new FakeTokenVerifier();
    issuer = new FakeSessionCookieIssuer();
    verifier.cookies.set('good', identity({ uid: 'u9' }));
  });

  it('revokes the refresh tokens of the user the cookie belongs to', async () => {
    expect((await build().execute('good')).ok).toBe(true);
    expect(issuer.revoked).toEqual(['u9']);
  });

  it.each([undefined, '', 'unknown'])('is unauthenticated for cookie %j', async (cookie) => {
    expect(await build().execute(cookie)).toEqual({
      ok: false,
      error: { code: 'unauthenticated' },
    });
    expect(issuer.revoked).toEqual([]);
  });

  it('is auth-unavailable when Firebase Auth is down', async () => {
    issuer.unavailable = true;
    expect(await build().execute('good')).toEqual({
      ok: false,
      error: { code: 'auth-unavailable' },
    });
  });
});
