import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../../shared/lib/api-client';
import { createSession, endSession } from './api';

const respond = (status: number, body: unknown) =>
  vi.fn().mockResolvedValue(
    new Response(JSON.stringify(body), {
      status,
      headers: { 'Content-Type': 'application/json' },
    }),
  );

afterEach(() => vi.unstubAllGlobals());

describe('auth api', () => {
  it('POSTs the ID token to /api/auth/session', async () => {
    const fetchMock = respond(200, { ok: true });
    vi.stubGlobal('fetch', fetchMock);

    await createSession('tok');

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('/api/auth/session');
    expect(init.method).toBe('POST');
    expect(init.body).toBe(JSON.stringify({ idToken: 'tok' }));
  });

  it('surfaces the envelope code as ApiError', async () => {
    vi.stubGlobal(
      'fetch',
      respond(403, { requestId: 'r1', error: { code: 'FORBIDDEN', message: 'nope' } }),
    );
    await expect(createSession('tok')).rejects.toMatchObject({
      name: 'ApiError',
      code: 'FORBIDDEN',
    });
    await expect(createSession('tok')).rejects.toBeInstanceOf(ApiError);
  });

  it('rejects a 200 with an unexpected body', async () => {
    vi.stubGlobal('fetch', respond(200, { hello: 'world' }));
    await expect(endSession()).rejects.toMatchObject({ code: 'INVALID_RESPONSE' });
  });

  it('POSTs /api/auth/logout', async () => {
    const fetchMock = respond(200, { ok: true });
    vi.stubGlobal('fetch', fetchMock);
    await endSession();
    expect((fetchMock.mock.calls[0] as [string])[0]).toBe('/api/auth/logout');
  });
});
