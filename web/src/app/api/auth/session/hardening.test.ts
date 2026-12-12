import { describe, expect, it } from 'vitest';
import { bffRequest, stubUpstream, upstream } from '../../../../shared/server/testing/bff-test-kit';
import { POST } from './route';

const grant = (maxAgeSeconds: unknown) => upstream({ sessionCookie: 'abc.def', maxAgeSeconds });

describe('POST /api/auth/session grant validation', () => {
  it.each([0, -5, 1_209_601, 1.5, '3600'])('rejects maxAgeSeconds=%s with 502', async (value) => {
    stubUpstream(() => Promise.resolve(grant(value)));
    const response = await POST(bffRequest('/api/auth/session', { body: { idToken: 't' } }));
    expect(response.status).toBe(502);
    expect(response.cookies.get('session')).toBeUndefined();
  });

  it('accepts the 14 day maximum, with or without expiresAt', async () => {
    stubUpstream(() => Promise.resolve(grant(1_209_600)));
    const response = await POST(bffRequest('/api/auth/session', { body: { idToken: 't' } }));
    expect(response.status).toBe(200);
  });

  it('rejects a session value that could not be read back', async () => {
    stubUpstream(() => Promise.resolve(upstream({ sessionCookie: 'a b;c', maxAgeSeconds: 60 })));
    const response = await POST(bffRequest('/api/auth/session', { body: { idToken: 't' } }));
    expect(response.status).toBe(502);
  });
});
