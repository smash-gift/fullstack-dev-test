import { describe, expect, it, vi } from 'vitest';
import { ApiError, createApiClient } from './index';

const json = (body: unknown, status = 200): Response =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

const asIs = (data: unknown): unknown => data;

describe('api-client', () => {
  it('sends same-origin JSON and returns the parsed typed body', async () => {
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(json({ n: 1 }));
    const client = createApiClient({ fetchImpl });
    const result = await client.request('/api/suggestions', {
      method: 'POST',
      body: { a: 1 },
      parse: (d) => (d as { n: number }).n,
    });
    expect(result).toBe(1);
    const [url, init] = fetchImpl.mock.calls[0] ?? [];
    expect(url).toBe('/api/suggestions');
    expect(init?.credentials).toBe('same-origin');
    expect(init?.body).toBe('{"a":1}');
  });

  it.each([
    'https://evil.example/api/x',
    '//evil.example/api/x',
    '/other',
    '/api/../x',
    '/api/%2e%2e/x',
    '/\\evil.example/api/x',
  ])('refuses a path that is not a same-origin /api/ route: %s', async (path) => {
    const fetchImpl = vi.fn<typeof fetch>();
    await expect(createApiClient({ fetchImpl }).request(path, { parse: asIs })).rejects.toThrow(
      TypeError,
    );
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('maps the API error envelope to a typed ApiError', async () => {
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockResolvedValue(
        json({ requestId: 'r-1', error: { code: 'RATE_LIMITED', message: 'Slow down' } }, 429),
      );
    const error = await createApiClient({ fetchImpl })
      .request('/api/x', { parse: asIs })
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({
      status: 429,
      code: 'RATE_LIMITED',
      message: 'Slow down',
      requestId: 'r-1',
    });
  });

  it('falls back to UNKNOWN when an error body is not the envelope', async () => {
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockResolvedValue(new Response('<html>502</html>', { status: 502 }));
    await expect(
      createApiClient({ fetchImpl }).request('/api/x', { parse: asIs }),
    ).rejects.toMatchObject({
      status: 502,
      code: 'UNKNOWN',
    });
  });

  it('reports INVALID_RESPONSE when a 2xx body fails the parser', async () => {
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(json({ wrong: true }));
    const parse = (): never => {
      throw new Error('shape');
    };
    await expect(createApiClient({ fetchImpl }).request('/api/x', { parse })).rejects.toMatchObject(
      {
        code: 'INVALID_RESPONSE',
      },
    );
  });

  it('turns a network failure into NETWORK_ERROR', async () => {
    const fetchImpl = vi.fn<typeof fetch>().mockRejectedValue(new TypeError('failed to fetch'));
    await expect(
      createApiClient({ fetchImpl }).request('/api/x', { parse: asIs }),
    ).rejects.toMatchObject({
      status: 0,
      code: 'NETWORK_ERROR',
    });
  });

  it('aborts after the timeout and reports TIMEOUT', async () => {
    const fetchImpl = vi.fn<typeof fetch>(
      (_url, init) =>
        new Promise((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => {
            reject(new DOMException('aborted', 'AbortError'));
          });
        }),
    );
    await expect(
      createApiClient({ fetchImpl, timeoutMs: 20 }).request('/api/x', { parse: asIs }),
    ).rejects.toMatchObject({ code: 'TIMEOUT' });
  });

  it('lets a caller cancellation through untranslated', async () => {
    const controller = new AbortController();
    const fetchImpl = vi.fn<typeof fetch>(
      (_url, init) =>
        new Promise((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => {
            reject(new DOMException('aborted', 'AbortError'));
          });
        }),
    );
    const pending = createApiClient({ fetchImpl }).request('/api/x', {
      parse: asIs,
      signal: controller.signal,
    });
    controller.abort();
    await expect(pending).rejects.toMatchObject({ name: 'AbortError' });
  });

  it('fetches the normalised path', async () => {
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(json({}));
    await createApiClient({ fetchImpl }).request('/api/a/./b?q=1', { parse: asIs });
    expect(fetchImpl.mock.calls[0]?.[0]).toBe('/api/a/b?q=1');
  });

  it('reports TIMEOUT when the deadline hits while the body is being read', async () => {
    const response = {
      ok: true,
      status: 200,
      json: () =>
        new Promise((_resolve, reject) => {
          setTimeout(() => {
            reject(new DOMException('aborted', 'AbortError'));
          }, 40);
        }),
    } as unknown as Response;
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(response);
    await expect(
      createApiClient({ fetchImpl, timeoutMs: 20 }).request('/api/x', { parse: asIs }),
    ).rejects.toMatchObject({ code: 'TIMEOUT' });
  });

  it('lets a caller abort during the body read through untranslated', async () => {
    const controller = new AbortController();
    const response = {
      ok: true,
      status: 200,
      json: () => {
        controller.abort();
        return Promise.reject(new DOMException('aborted', 'AbortError'));
      },
    } as unknown as Response;
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(response);
    await expect(
      createApiClient({ fetchImpl }).request('/api/x', { parse: asIs, signal: controller.signal }),
    ).rejects.toMatchObject({ name: 'AbortError' });
  });
});
