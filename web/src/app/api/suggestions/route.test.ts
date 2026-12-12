import { describe, expect, it, vi } from 'vitest';
import {
  API,
  bffRequest,
  headerOf,
  stubUpstream,
  upstream,
} from '../../../shared/server/testing/bff-test-kit';
import { POST } from './route';

const body = {
  occasion: { kind: 'birthday' },
  relationship: { kind: 'friend' },
  locale: 'en',
};
const withCookie = { cookie: 'session=SESS-VALUE' };
const served = { requestId: 'h-1', tenant: 'acme', source: 'llm', suggestions: ['a', 'b'] };

describe('POST /api/suggestions', () => {
  it('forwards the body with the Bearer cookie and the forwarded headers', async () => {
    vi.stubEnv('TRUSTED_PROXY_HOPS', '1');
    const fetchStub = stubUpstream(() => Promise.resolve(upstream(served)));
    const response = await POST(bffRequest('/api/suggestions', { body, headers: withCookie }));

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual(served);
    expect(response.headers.get('cache-control')).toBe('no-store');
    const [url, init] = fetchStub.mock.calls[0] ?? [];
    expect(url).toBe(`${API}/v1/suggestions`);
    expect(JSON.parse(init?.body as string)).toEqual(body);
    expect(headerOf(init, 'authorization')).toBe('Bearer SESS-VALUE');
    expect(headerOf(init, 'x-forwarded-host')).toBe('acme.localhost:3000');
    expect(headerOf(init, 'x-forwarded-for')).toBe('203.0.113.7');
    // Browser headers are not relayed: only what the BFF sets on purpose.
    expect(headerOf(init, 'cookie')).toBeNull();
    expect(headerOf(init, 'origin')).toBeNull();
  });

  it('overwrites a spoofed X-Forwarded-For instead of appending', async () => {
    vi.stubEnv('TRUSTED_PROXY_HOPS', '1');
    const fetchStub = stubUpstream(() => Promise.resolve(upstream(served)));
    await POST(
      bffRequest('/api/suggestions', {
        body,
        headers: { ...withCookie, 'x-forwarded-for': '1.1.1.1, 2.2.2.2, 203.0.113.7' },
      }),
    );
    expect(headerOf(fetchStub.mock.calls[0]?.[1], 'x-forwarded-for')).toBe('203.0.113.7');
  });

  it('answers 401 without calling the API when there is no session cookie', async () => {
    const fetchStub = stubUpstream(() => Promise.resolve(upstream(served)));
    const response = await POST(bffRequest('/api/suggestions', { body }));
    expect(response.status).toBe(401);
    expect(fetchStub).not.toHaveBeenCalled();
  });

  it('rejects a cross-site Origin with 403', async () => {
    const fetchStub = stubUpstream(() => Promise.resolve(upstream(served)));
    const response = await POST(
      bffRequest('/api/suggestions', {
        body,
        headers: { ...withCookie, origin: 'http://evil.example' },
      }),
    );
    expect(response.status).toBe(403);
    expect(((await response.json()) as { error: { code: string } }).error.code).toBe(
      'ORIGIN_MISMATCH',
    );
    expect(fetchStub).not.toHaveBeenCalled();
  });

  it('rejects a non-JSON content type with 415 and an oversized body with 413', async () => {
    const fetchStub = stubUpstream(() => Promise.resolve(upstream(served)));
    const wrongType = await POST(
      bffRequest('/api/suggestions', {
        body,
        headers: { ...withCookie, 'content-type': 'text/plain' },
      }),
    );
    expect(wrongType.status).toBe(415);
    const huge = await POST(
      bffRequest('/api/suggestions', {
        raw: JSON.stringify({ x: 'a'.repeat(40_000) }),
        headers: withCookie,
      }),
    );
    expect(huge.status).toBe(413);
    expect(fetchStub).not.toHaveBeenCalled();
  });

  it('passes 429 through with Retry-After and a generic message', async () => {
    stubUpstream(() =>
      Promise.resolve(
        upstream(
          {
            requestId: 'r-9',
            error: { code: 'QUOTA_EXCEEDED', message: 'Monthly quota exceeded for tenant acme' },
          },
          429,
          { 'retry-after': '3600' },
        ),
      ),
    );
    const response = await POST(bffRequest('/api/suggestions', { body, headers: withCookie }));
    expect(response.status).toBe(429);
    expect(response.headers.get('retry-after')).toBe('3600');
    const json = (await response.json()) as { error: { code: string; message: string } };
    expect(json.error.code).toBe('QUOTA_EXCEEDED');
    expect(json.error.message).not.toContain('acme');
  });

  it('drops a malformed Retry-After', async () => {
    stubUpstream(() =>
      Promise.resolve(
        upstream({ error: { code: 'RATE_LIMITED', message: 'x' } }, 429, {
          'retry-after': 'soon\r\nX: y',
        }),
      ),
    );
    const response = await POST(bffRequest('/api/suggestions', { body, headers: withCookie }));
    expect(response.headers.get('retry-after')).toBeNull();
  });

  it('never leaks stack traces or provider text from a 5xx, and maps 500 to 502', async () => {
    stubUpstream(() =>
      Promise.resolve(
        upstream(
          {
            error: {
              code: 'INTERNAL',
              message: 'at Object.<anonymous> (/app/x.js:1:1) gemini key',
            },
            stack: 's',
          },
          500,
        ),
      ),
    );
    const response = await POST(bffRequest('/api/suggestions', { body, headers: withCookie }));
    expect(response.status).toBe(502);
    const text = await response.text();
    expect(text).not.toMatch(/gemini|Object\.<anonymous>|stack/);
  });

  it('replaces an upstream code that is not an upper-case identifier', async () => {
    stubUpstream(() =>
      Promise.resolve(
        upstream({ error: { code: '<script>alert(1)</script>', message: 'x' } }, 409),
      ),
    );
    const response = await POST(bffRequest('/api/suggestions', { body, headers: withCookie }));
    expect(response.status).toBe(409);
    expect(((await response.json()) as { error: { code: string } }).error.code).toBe(
      'UPSTREAM_ERROR',
    );
  });

  it('treats a 400 without a usable code as VALIDATION_ERROR', async () => {
    stubUpstream(() =>
      Promise.resolve(upstream({ error: { code: 'bad code', message: 'x' } }, 400)),
    );
    const response = await POST(bffRequest('/api/suggestions', { body, headers: withCookie }));
    expect(response.status).toBe(400);
    expect(((await response.json()) as { error: { code: string } }).error.code).toBe(
      'VALIDATION_ERROR',
    );
  });

  it('maps 403 TENANT_INACTIVE and 503 AUTH_UNAVAILABLE through', async () => {
    for (const [status, code] of [
      [403, 'TENANT_INACTIVE'],
      [503, 'AUTH_UNAVAILABLE'],
    ] as const) {
      stubUpstream(() => Promise.resolve(upstream({ error: { code, message: 'x' } }, status)));
      const response = await POST(bffRequest('/api/suggestions', { body, headers: withCookie }));
      expect(response.status).toBe(status);
      expect(((await response.json()) as { error: { code: string } }).error.code).toBe(code);
    }
  });
});
