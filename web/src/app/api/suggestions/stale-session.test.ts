import { describe, expect, it } from 'vitest';
import { bffRequest, stubUpstream, upstream } from '../../../shared/server/testing/bff-test-kit';
import { POST } from './route';

const body = { occasion: { kind: 'birthday' }, relationship: { kind: 'friend' }, locale: 'en' };

describe('POST /api/suggestions with a dead session', () => {
  it('expires the BFF cookie when the API answers 401', async () => {
    stubUpstream(() =>
      Promise.resolve(
        upstream({ requestId: 'r', error: { code: 'UNAUTHORIZED', message: 'x' } }, 401),
      ),
    );
    const response = await POST(
      bffRequest('/api/suggestions', { body, headers: { cookie: 'session=OLD' } }),
    );
    expect(response.status).toBe(401);
    expect(response.cookies.get('session')).toMatchObject({ value: '', maxAge: 0, path: '/' });
  });

  it('keeps the cookie on other errors', async () => {
    stubUpstream(() =>
      Promise.resolve(upstream({ error: { code: 'RATE_LIMITED', message: 'x' } }, 429)),
    );
    const response = await POST(
      bffRequest('/api/suggestions', { body, headers: { cookie: 'session=OK' } }),
    );
    expect(response.cookies.get('session')).toBeUndefined();
  });
});
