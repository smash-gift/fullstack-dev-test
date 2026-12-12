import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  bffRequest,
  headerOf,
  stubUpstream,
  upstream,
} from '../../../shared/server/testing/bff-test-kit';
import { POST } from './route';

const body = { occasion: { kind: 'birthday' }, relationship: { kind: 'friend' }, locale: 'en' };
const withCookie = { cookie: 'session=SESS-VALUE' };
const served = { requestId: 'h-1', suggestions: ['a'] };
const errorText = (r: Response) =>
  r.json() as Promise<{ requestId: string; error: { code: string } }>;

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('POST /api/suggestions hardening', () => {
  it('does not follow upstream redirects', async () => {
    const fetchStub = stubUpstream(() => Promise.resolve(upstream(served)));
    await POST(bffRequest('/api/suggestions', { body, headers: withCookie }));
    expect(fetchStub.mock.calls[0]?.[1]).toMatchObject({ redirect: 'manual', method: 'POST' });
  });

  it('rejects a JSON array body with 400', async () => {
    const fetchStub = stubUpstream(() => Promise.resolve(upstream(served)));
    const response = await POST(
      bffRequest('/api/suggestions', { raw: '[1]', headers: withCookie }),
    );
    expect(response.status).toBe(400);
    expect(fetchStub).not.toHaveBeenCalled();
  });

  it('answers 502 when a 200 body is not a JSON object', async () => {
    stubUpstream(() => Promise.resolve(upstream(['x'])));
    const response = await POST(bffRequest('/api/suggestions', { body, headers: withCookie }));
    expect(response.status).toBe(502);
  });

  it('answers 413 from the declared Content-Length without reading the body', async () => {
    const fetchStub = stubUpstream(() => Promise.resolve(upstream(served)));
    const response = await POST(
      bffRequest('/api/suggestions', {
        body,
        headers: { ...withCookie, 'content-length': '20000' },
      }),
    );
    expect(response.status).toBe(413);
    expect(fetchStub).not.toHaveBeenCalled();
  });

  it('answers 504 when the API stalls while streaming its body', async () => {
    vi.useFakeTimers();
    stubUpstream((_url, init) => {
      const stream = new ReadableStream<Uint8Array>({
        start(controller) {
          init.signal?.addEventListener('abort', () => {
            controller.error(new DOMException('aborted', 'AbortError'));
          });
        },
      });
      return Promise.resolve(new Response(stream, { status: 200 }));
    });
    const pending = POST(bffRequest('/api/suggestions', { body, headers: withCookie }));
    await vi.advanceTimersByTimeAsync(15_001);
    expect((await pending).status).toBe(504);
  });

  it('collapses an oversized upstream body to a 502 instead of buffering it', async () => {
    stubUpstream(() =>
      Promise.resolve(new Response(JSON.stringify({ pad: 'a'.repeat(300_000) }), { status: 200 })),
    );
    const response = await POST(bffRequest('/api/suggestions', { body, headers: withCookie }));
    expect(response.status).toBe(502);
  });

  it.each([404, 405, 302, 500, 504])(
    'maps an upstream %i to 502 UPSTREAM_ERROR',
    async (status) => {
      stubUpstream(() =>
        Promise.resolve(upstream({ error: { code: 'NOT_FOUND', message: 'x' } }, status)),
      );
      const response = await POST(bffRequest('/api/suggestions', { body, headers: withCookie }));
      expect(response.status).toBe(502);
      expect((await errorText(response)).error.code).toBe('UPSTREAM_ERROR');
    },
  );

  it.each([400, 401, 403, 409, 413, 415, 422, 429, 503])('keeps an upstream %i', async (status) => {
    stubUpstream(() =>
      Promise.resolve(upstream({ error: { code: 'SOME_CODE', message: 'x' } }, status)),
    );
    const response = await POST(bffRequest('/api/suggestions', { body, headers: withCookie }));
    expect(response.status).toBe(status);
  });

  it('treats a cookie with control characters as no session and clears it', async () => {
    const fetchStub = stubUpstream(() => Promise.resolve(upstream(served)));
    const response = await POST(
      bffRequest('/api/suggestions', { body, headers: { cookie: 'session=abc%0d%0aX-Evil:1' } }),
    );
    expect(response.status).toBe(401);
    expect(fetchStub).not.toHaveBeenCalled();
    expect(response.cookies.get('session')).toMatchObject({ value: '', maxAge: 0 });
  });

  it('fails with a logged 500 (not a disguised 502) when API_URL is missing', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const fetchStub = stubUpstream(() => Promise.resolve(upstream(served)));
    vi.stubEnv('API_URL', '');
    const response = await POST(bffRequest('/api/suggestions', { body, headers: withCookie }));
    expect(response.status).toBe(500);
    expect(fetchStub).not.toHaveBeenCalled();
    expect(log).toHaveBeenCalledOnce();
  });

  it('logs one safe line for a server-side failure', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    stubUpstream(() => Promise.reject(new TypeError('connect ECONNREFUSED 10.0.0.5:8080')));
    const response = await POST(bffRequest('/api/suggestions', { body, headers: withCookie }));
    const { requestId } = await errorText(response);
    expect(log).toHaveBeenCalledOnce();
    const line = String(log.mock.calls[0]?.[0]);
    expect(line).toContain('502 UPSTREAM_ERROR /api/suggestions');
    expect(line).toContain(`requestId=${requestId}`);
    expect(line).toContain('cause=TypeError');
    expect(line).not.toMatch(/10\.0\.0\.5|SESS-VALUE/);
  });

  it('does not log client errors', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    stubUpstream(() => Promise.resolve(upstream(served)));
    await POST(bffRequest('/api/suggestions', { raw: '[1]', headers: withCookie }));
    expect(log).not.toHaveBeenCalled();
  });

  it('refuses COOKIE_SECURE=false in production with a logged 500', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('COOKIE_SECURE', 'false');
    stubUpstream(() => Promise.resolve(upstream(served)));
    const response = await POST(bffRequest('/api/suggestions', { body, headers: withCookie }));
    expect(response.status).toBe(500);
    expect(log).toHaveBeenCalledOnce();
  });

  it('forwards no X-Forwarded-For by default, whatever the client sent', async () => {
    const fetchStub = stubUpstream(() => Promise.resolve(upstream(served)));
    await POST(
      bffRequest('/api/suggestions', {
        body,
        headers: { ...withCookie, 'x-forwarded-for': '198.51.100.9' },
      }),
    );
    expect(headerOf(fetchStub.mock.calls[0]?.[1], 'x-forwarded-for')).toBeNull();
  });

  it.each([
    ['2', '9.9.9.9, 198.51.100.9, 203.0.113.7', '198.51.100.9'],
    ['3', '198.51.100.9, 203.0.113.7', null],
    ['2', '203.0.113.7', null],
  ])('with TRUSTED_PROXY_HOPS=%s picks the right entry (%s)', async (hops, xff, expected) => {
    vi.stubEnv('TRUSTED_PROXY_HOPS', hops);
    const fetchStub = stubUpstream(() => Promise.resolve(upstream(served)));
    await POST(
      bffRequest('/api/suggestions', { body, headers: { ...withCookie, 'x-forwarded-for': xff } }),
    );
    expect(headerOf(fetchStub.mock.calls[0]?.[1], 'x-forwarded-for')).toBe(expected);
  });
});
