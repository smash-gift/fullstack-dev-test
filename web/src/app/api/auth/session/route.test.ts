import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  API,
  bffRequest,
  headerOf,
  stubUpstream,
  upstream,
} from '../../../../shared/server/testing/bff-test-kit';
import { POST } from './route';

const SECRET = 'SESSION-COOKIE-SECRET-VALUE';
const ok = () =>
  upstream({
    sessionCookie: SECRET,
    expiresAt: '2026-12-17T00:00:00.000Z',
    maxAgeSeconds: 432000,
  });

describe('POST /api/auth/session', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('exchanges the id token and sets a host-only httpOnly SameSite=Lax cookie', async () => {
    const fetchStub = stubUpstream(() => Promise.resolve(ok()));
    const response = await POST(bffRequest('/api/auth/session', { body: { idToken: 'tok' } }));

    expect(response.status).toBe(200);
    const cookie = response.cookies.get('session');
    expect(cookie).toMatchObject({
      value: SECRET,
      httpOnly: true,
      sameSite: 'lax',
      path: '/',
      maxAge: 432000,
    });
    // Host-only: a Domain attribute would share the session across tenant subdomains.
    expect(cookie).not.toHaveProperty('domain');
    expect(response.headers.get('cache-control')).toBe('no-store');

    const [url, init] = fetchStub.mock.calls[0] ?? [];
    expect(url).toBe(`${API}/v1/auth/session`);
    expect(init?.body).toBe('{"idToken":"tok"}');
  });

  it('never puts the cookie value in the JSON body', async () => {
    stubUpstream(() => Promise.resolve(ok()));
    const response = await POST(bffRequest('/api/auth/session', { body: { idToken: 'tok' } }));
    const text = await response.text();
    expect(JSON.parse(text)).toEqual({ ok: true });
    expect(text).not.toContain(SECRET);
  });

  it('is Secure with the __Host- prefix when COOKIE_SECURE=true', async () => {
    vi.stubEnv('COOKIE_SECURE', 'true');
    stubUpstream(() => Promise.resolve(ok()));
    const response = await POST(bffRequest('/api/auth/session', { body: { idToken: 'tok' } }));
    expect(response.cookies.get('__Host-session')).toMatchObject({ secure: true, path: '/' });
    expect(response.cookies.get('session')).toBeUndefined();
    vi.unstubAllEnvs();
  });

  it('is Secure by default in production', async () => {
    vi.stubEnv('NODE_ENV', 'production');
    stubUpstream(() => Promise.resolve(ok()));
    const response = await POST(bffRequest('/api/auth/session', { body: { idToken: 'tok' } }));
    expect(response.cookies.get('__Host-session')?.secure).toBe(true);
    vi.unstubAllEnvs();
  });

  it('rejects a cross-site or missing Origin with 403 and never calls the API', async () => {
    const fetchStub = stubUpstream(() => Promise.resolve(ok()));
    for (const origin of [
      'http://evil.example',
      'http://globex.localhost:3000',
      'null',
      undefined,
    ]) {
      const response = await POST(
        bffRequest('/api/auth/session', { body: { idToken: 'tok' }, headers: { origin } }),
      );
      expect(response.status).toBe(403);
      expect(((await response.json()) as { error: { code: string } }).error.code).toBe(
        'ORIGIN_MISMATCH',
      );
      expect(response.cookies.get('session')).toBeUndefined();
    }
    expect(fetchStub).not.toHaveBeenCalled();
  });

  it('forwards the browser Host as X-Forwarded-Host and OVERWRITES X-Forwarded-For', async () => {
    // One trusted proxy in front of Next.js: its entry is the rightmost one.
    vi.stubEnv('TRUSTED_PROXY_HOPS', '1');
    const fetchStub = stubUpstream(() => Promise.resolve(ok()));
    await POST(
      bffRequest('/api/auth/session', {
        body: { idToken: 'tok' },
        // Entries to the left of the trusted proxy's are whatever the client claimed.
        headers: { 'x-forwarded-for': '6.6.6.6, 198.51.100.9' },
      }),
    );
    const init = fetchStub.mock.calls[0]?.[1];
    expect(headerOf(init, 'x-forwarded-host')).toBe('acme.localhost:3000');
    expect(headerOf(init, 'x-forwarded-for')).toBe('198.51.100.9');
  });

  it('sends no X-Forwarded-For when the request carries no usable client IP', async () => {
    vi.stubEnv('TRUSTED_PROXY_HOPS', '1');
    const fetchStub = stubUpstream(() => Promise.resolve(ok()));
    await POST(
      bffRequest('/api/auth/session', {
        body: { idToken: 'tok' },
        headers: { 'x-forwarded-for': 'not-an-ip' },
      }),
    );
    expect(headerOf(fetchStub.mock.calls[0]?.[1], 'x-forwarded-for')).toBeNull();
  });

  it('answers 400 for a malformed body without calling the API', async () => {
    const fetchStub = stubUpstream(() => Promise.resolve(ok()));
    for (const init of [{ raw: '{nope' }, { body: {} }, { body: { idToken: 5 } }]) {
      const response = await POST(bffRequest('/api/auth/session', init));
      expect(response.status).toBe(400);
      expect(((await response.json()) as { error: { code: string } }).error.code).toBe(
        'VALIDATION_ERROR',
      );
    }
    expect(fetchStub).not.toHaveBeenCalled();
  });

  it('passes RECENT_SIGN_IN_REQUIRED through with a generic message', async () => {
    stubUpstream(() =>
      Promise.resolve(
        upstream(
          { requestId: 'r-1', error: { code: 'RECENT_SIGN_IN_REQUIRED', message: 'server text' } },
          401,
        ),
      ),
    );
    const response = await POST(bffRequest('/api/auth/session', { body: { idToken: 'tok' } }));
    expect(response.status).toBe(401);
    const body = (await response.json()) as {
      requestId: string;
      error: { code: string; message: string };
    };
    expect(body.error.code).toBe('RECENT_SIGN_IN_REQUIRED');
    expect(body.error.message).not.toContain('server text');
    expect(body.requestId).toBe('r-1');
    expect(response.cookies.get('session')).toBeUndefined();
  });

  it('answers 504 with a friendly envelope when the API exceeds 15 s', async () => {
    vi.useFakeTimers();
    stubUpstream(
      (_url, init) =>
        new Promise((_resolve, reject) => {
          init.signal?.addEventListener('abort', () => {
            reject(new DOMException('timeout', 'TimeoutError'));
          });
        }),
    );
    const pending = POST(bffRequest('/api/auth/session', { body: { idToken: 'tok' } }));
    await vi.advanceTimersByTimeAsync(15_001);
    const response = await pending;
    expect(response.status).toBe(504);
    expect(((await response.json()) as { error: { code: string } }).error.code).toBe(
      'GATEWAY_TIMEOUT',
    );
  });

  it('answers 502 when the API is unreachable and never leaks the cause', async () => {
    stubUpstream(() => Promise.reject(new TypeError('connect ECONNREFUSED 10.0.0.5:8080')));
    const response = await POST(bffRequest('/api/auth/session', { body: { idToken: 'tok' } }));
    expect(response.status).toBe(502);
    expect(await response.text()).not.toContain('10.0.0.5');
  });

  it('answers 502 when a 200 body is not the session contract', async () => {
    stubUpstream(() => Promise.resolve(upstream({ nope: true })));
    const response = await POST(bffRequest('/api/auth/session', { body: { idToken: 'tok' } }));
    expect(response.status).toBe(502);
    expect(response.cookies.get('session')).toBeUndefined();
  });
});
