import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError, requestSuggestions } from '../lib/api';

const INPUT = { occasion: 'birthday', relationship: 'friend' };

function fakeResponse(status: number, body: unknown): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  } as Response;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('browser API client', () => {
  it('returns the payload on success', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        fakeResponse(200, { suggestions: ['Um.', 'Dois.'], fallback: false }),
      ),
    );

    await expect(requestSuggestions(INPUT)).resolves.toEqual({
      suggestions: ['Um.', 'Dois.'],
      fallback: false,
    });
  });

  it('translates a rate limit error into a pt-BR message', async () => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValue(
          fakeResponse(429, { error: { code: 'RATE_LIMITED', message: 'Too many requests.' } }),
        ),
    );

    const error = await requestSuggestions(INPUT).catch((reason: unknown) => reason);

    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ code: 'RATE_LIMITED' });
    expect((error as ApiError).message).toContain('Muitas tentativas');
    expect((error as ApiError).message).not.toContain('Too many requests');
  });

  it('falls back to a generic pt-BR message for unknown codes', async () => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValue(
          fakeResponse(502, { error: { code: 'SOMETHING_NEW', message: 'upstream failed' } }),
        ),
    );

    const error = (await requestSuggestions(INPUT).catch((reason: unknown) => reason)) as ApiError;

    expect(error.code).toBe('SOMETHING_NEW');
    expect(error.message).toContain('Não foi possível gerar as sugestões');
  });

  it('reports a network failure when fetch throws', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('failed to fetch')));

    const error = (await requestSuggestions(INPUT).catch((reason: unknown) => reason)) as ApiError;

    expect(error.code).toBe('NETWORK');
    expect(error.message).toContain('Não foi possível conectar');
  });

  it('reports a timeout when the request is aborted by timeout', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockRejectedValue(new DOMException('timed out', 'TimeoutError')),
    );

    const error = (await requestSuggestions(INPUT).catch((reason: unknown) => reason)) as ApiError;

    expect(error.code).toBe('TIMEOUT');
    expect(error.message).toContain('demorou demais');
  });

  it('rejects a 200 response with an unexpected shape', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(fakeResponse(200, { unexpected: true })));

    const error = (await requestSuggestions(INPUT).catch((reason: unknown) => reason)) as ApiError;

    expect(error.code).toBe('INVALID_RESPONSE');
  });
});
