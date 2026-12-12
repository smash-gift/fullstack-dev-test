import { describe, expect, it } from 'vitest';
import {
  API,
  bffRequest,
  headerOf,
  stubUpstream,
  upstream,
} from '../../../../shared/server/testing/bff-test-kit';
import { POST } from './route';

const withCookie = { cookie: 'session=SESS-VALUE' };

describe('POST /api/auth/logout', () => {
  it('calls the API with the cookie as Bearer and clears the cookie', async () => {
    const fetchStub = stubUpstream(() => Promise.resolve(new Response(null, { status: 204 })));
    const response = await POST(bffRequest('/api/auth/logout', { headers: withCookie }));

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true });
    const [url, init] = fetchStub.mock.calls[0] ?? [];
    expect(url).toBe(`${API}/v1/auth/logout`);
    expect(headerOf(init, 'authorization')).toBe('Bearer SESS-VALUE');
    expect(headerOf(init, 'x-forwarded-host')).toBe('acme.localhost:3000');
    expect(response.cookies.get('session')).toMatchObject({ value: '', maxAge: 0, path: '/' });
    expect(response.headers.get('cache-control')).toBe('no-store');
  });

  it.each([
    [
      '401 from the API',
      () =>
        Promise.resolve(
          upstream({ requestId: 'r', error: { code: 'UNAUTHORIZED', message: 'x' } }, 401),
        ),
    ],
    [
      '503 from the API',
      () => Promise.resolve(upstream({ error: { code: 'AUTH_UNAVAILABLE', message: 'x' } }, 503)),
    ],
    ['network failure', () => Promise.reject(new TypeError('boom'))],
  ])('clears the cookie even on %s', async (_name, impl) => {
    stubUpstream(impl);
    const response = await POST(bffRequest('/api/auth/logout', { headers: withCookie }));
    expect(response.cookies.get('session')).toMatchObject({ value: '', maxAge: 0 });
    expect(response.status).toBe(200);
  });

  it('clears the cookie and skips the API when there is no cookie', async () => {
    const fetchStub = stubUpstream(() => Promise.resolve(new Response(null, { status: 204 })));
    const response = await POST(bffRequest('/api/auth/logout'));
    expect(fetchStub).not.toHaveBeenCalled();
    expect(response.cookies.get('session')).toMatchObject({ maxAge: 0 });
  });

  it('rejects a cross-site Origin with 403 and does NOT log the user out', async () => {
    const fetchStub = stubUpstream(() => Promise.resolve(new Response(null, { status: 204 })));
    const response = await POST(
      bffRequest('/api/auth/logout', { headers: { ...withCookie, origin: 'http://evil.example' } }),
    );
    expect(response.status).toBe(403);
    expect(((await response.json()) as { error: { code: string } }).error.code).toBe(
      'ORIGIN_MISMATCH',
    );
    expect(fetchStub).not.toHaveBeenCalled();
    expect(response.cookies.get('session')).toBeUndefined();
  });
});
