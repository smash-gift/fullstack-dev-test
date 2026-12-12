import { afterEach, describe, expect, it, vi } from 'vitest';
import { bffRequest, stubUpstream } from '../../../../shared/server/testing/bff-test-kit';
import { POST } from './route';

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('POST /api/auth/logout when cookies are Secure', () => {
  it('reads the __Host- cookie and expires both variants', async () => {
    vi.stubEnv('COOKIE_SECURE', 'true');
    vi.stubEnv('TRUSTED_PROXY_HOPS', '1');
    const fetchStub = stubUpstream(() => Promise.resolve(new Response(null, { status: 204 })));
    const response = await POST(
      bffRequest('/api/auth/logout', {
        headers: {
          cookie: '__Host-session=S',
          'x-forwarded-proto': 'https',
          origin: 'https://acme.localhost:3000',
        },
      }),
    );
    expect(fetchStub).toHaveBeenCalledOnce();
    expect(response.cookies.get('__Host-session')).toMatchObject({
      maxAge: 0,
      secure: true,
      path: '/',
    });
    expect(response.cookies.get('session')).toMatchObject({ maxAge: 0 });
  });
});
