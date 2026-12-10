import { afterEach, describe, expect, it, vi } from 'vitest';
import { BackendError, requestSuggestions } from '../lib/backend';

const INPUT = { occasion: 'birthday', relationship: 'friend' };

function fakeResponse(
  status: number,
  body: unknown,
  headers: Record<string, string> = {},
): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
    headers: { get: (name: string) => headers[name.toLowerCase()] ?? null },
  } as unknown as Response;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('server-side backend client', () => {
  it('returns 2-3 suggestions from a healthy backend', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        fakeResponse(200, { suggestions: ['Um.', 'Dois.', 'Três.'], fallback: false }),
      ),
    );

    await expect(requestSuggestions(INPUT)).resolves.toEqual({
      suggestions: ['Um.', 'Dois.', 'Três.'],
      fallback: false,
    });
  });

  it('caps a contract-breaking response at 3 messages', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        fakeResponse(200, { suggestions: ['A.', 'B.', 'C.', 'D.'], fallback: false }),
      ),
    );

    await expect(requestSuggestions(INPUT)).resolves.toEqual({
      suggestions: ['A.', 'B.', 'C.'],
      fallback: false,
    });
  });

  it('rejects a response with fewer than 2 messages', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(fakeResponse(200, { suggestions: ['Só uma.'], fallback: false })),
    );

    await expect(requestSuggestions(INPUT)).rejects.toBeInstanceOf(BackendError);
    await expect(requestSuggestions(INPUT)).rejects.toMatchObject({ code: 'INVALID_RESPONSE' });
  });

  it('forwards the retry-after header on a 429', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        fakeResponse(
          429,
          { error: { code: 'RATE_LIMITED', message: 'Too many requests.' } },
          { 'retry-after': '30' },
        ),
      ),
    );

    const error = (await requestSuggestions(INPUT).catch((reason: unknown) => reason)) as BackendError;

    expect(error.code).toBe('RATE_LIMITED');
    expect(error.status).toBe(429);
    expect(error.retryAfter).toBe('30');
  });

  it('maps a timeout while calling the backend', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockRejectedValue(new DOMException('timed out', 'TimeoutError')),
    );

    const error = (await requestSuggestions(INPUT).catch((reason: unknown) => reason)) as BackendError;

    expect(error.code).toBe('BACKEND_TIMEOUT');
    expect(error.status).toBe(502);
  });

  it('maps a network failure while calling the backend', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('fetch failed')));

    const error = (await requestSuggestions(INPUT).catch((reason: unknown) => reason)) as BackendError;

    expect(error.code).toBe('BACKEND_UNAVAILABLE');
    expect(error.status).toBe(502);
  });
});
