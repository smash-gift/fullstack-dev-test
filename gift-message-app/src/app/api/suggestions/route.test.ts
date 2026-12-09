import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { logError } from '@/infra/logging/server-logger';
import { POST } from './route';

vi.mock('@/infra/logging/server-logger');

const API_URL =
  'http://firebase.test/demo-gift-message/us-central1/suggestions';
const API_REQUEST_ID = '6f1c2a4e-3b7d-4c8e-9f0a-1b2c3d4e5f60';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

const VALID = { occasion: 'Birthday', relationship: 'Friend' };
const SUGGESTIONS = {
  requestId: API_REQUEST_ID,
  source: 'llm',
  suggestions: [
    { id: '1', text: 'Happy birthday, my friend!' },
    { id: '2', text: 'Cheers to another great year.' },
  ],
};

const fetchMock = vi.fn<typeof fetch>();

beforeEach(() => {
  vi.stubEnv('SUGGESTIONS_API_URL', API_URL);
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  vi.useRealTimers();
});

function post(
  body: unknown,
  headers: Record<string, string> = { Authorization: 'Bearer id-token' },
) {
  return POST(
    new Request('http://localhost:3000/api/suggestions', {
      method: 'POST',
      headers,
      body: typeof body === 'string' ? body : JSON.stringify(body),
    }),
  );
}

function apiReplies(status: number, body: unknown, headers?: HeadersInit) {
  fetchMock.mockResolvedValueOnce(Response.json(body, { status, headers }));
}

function apiError(code: string) {
  return {
    error: { code, message: 'From the API.' },
    requestId: API_REQUEST_ID,
  };
}

function sentHeaders(): Headers {
  return new Headers(fetchMock.mock.calls[0]?.[1]?.headers);
}

async function expectError(response: Response, status: number, code: string) {
  expect(response.status).toBe(status);
  const body = await response.json();
  expect(body).toEqual({
    error: { code, message: expect.any(String) },
    requestId: expect.stringMatching(UUID),
  });
  return body as { requestId: string };
}

describe('POST /api/suggestions', () => {
  it.each([
    ['no Authorization header', {}],
    ['a token that is not a bearer token', { Authorization: 'Basic abc' }],
  ])('answers 401 to %s without calling the API', async (_, headers) => {
    await expectError(await post(VALID, headers), 401, 'UNAUTHENTICATED');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each([
    ['a body that is not JSON', 'not json'],
    ['an occasion too short', { ...VALID, occasion: 'a' }],
    ['an unknown tone', { ...VALID, tone: 'sarcastic' }],
    [
      'more than 6 excluded messages',
      { ...VALID, exclude: Array.from({ length: 7 }, () => 'Old one.') },
    ],
  ])('answers 400 to %s without calling the API', async (_, body) => {
    await expectError(await post(body), 400, 'INVALID_INPUT');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('forwards the token, a request id and the normalized body', async () => {
    apiReplies(200, SUGGESTIONS);

    await post({ occasion: '  Birthday ', relationship: 'Friend', extra: 1 });

    expect(fetchMock).toHaveBeenCalledOnce();
    expect(fetchMock.mock.calls[0]?.[0]).toBe(API_URL);
    expect(sentHeaders().get('Authorization')).toBe('Bearer id-token');
    expect(sentHeaders().get('x-request-id')).toMatch(UUID);
    expect(JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body))).toEqual({
      occasion: 'Birthday',
      relationship: 'Friend',
      tone: 'heartfelt',
      exclude: [],
    });
  });

  it('passes a 200 through with the request id it sent', async () => {
    apiReplies(200, SUGGESTIONS);

    const response = await post(VALID);

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual(SUGGESTIONS);
    expect(response.headers.get('x-request-id')).toBe(
      sentHeaders().get('x-request-id'),
    );
  });

  it.each<[number, string, string | null]>([
    [400, 'INVALID_INPUT', null],
    [401, 'UNAUTHENTICATED', null],
    [429, 'RATE_LIMITED', '30'],
    [500, 'INTERNAL_ERROR', null],
  ])(
    'passes a %i from the API through with its body and Retry-After',
    async (status, code, retryAfter) => {
      apiReplies(
        status,
        apiError(code),
        retryAfter ? { 'Retry-After': retryAfter } : undefined,
      );

      const response = await post(VALID);

      expect(response.status).toBe(status);
      expect(await response.json()).toEqual(apiError(code));
      expect(response.headers.get('Retry-After')).toBe(retryAfter);
    },
  );

  it('answers 502 and logs the cause when the API is unreachable', async () => {
    fetchMock.mockRejectedValueOnce(
      new TypeError('fetch failed', {
        cause: new Error('connect ECONNREFUSED 172.18.0.2:5001'),
      }),
    );

    const response = await post(VALID);

    const body = await expectError(response, 502, 'INTERNAL_ERROR');
    expect(JSON.stringify(body)).not.toContain('ECONNREFUSED');
    expect(logError).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({
        requestId: body.requestId,
        cause: expect.stringContaining('ECONNREFUSED'),
      }),
    );
  });

  // Both hang until the client's signal aborts them, as fetch does.
  const hangBeforeHeaders: typeof fetch = (_, init) =>
    new Promise((_, reject) => {
      const signal = init?.signal;
      signal?.addEventListener('abort', () => reject(signal.reason));
    });
  const hangInBody: typeof fetch = async (_, init) =>
    new Response(
      new ReadableStream({
        start(stream) {
          const signal = init?.signal;
          signal?.addEventListener('abort', () => stream.error(signal.reason));
        },
      }),
    );

  it.each([
    ['before the headers', hangBeforeHeaders],
    ['while sending the body', hangInBody],
  ])(
    'answers 502 and logs a timeout when the API hangs %s for 15 s',
    async (_, hang) => {
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
      fetchMock.mockImplementationOnce(hang);
      let settled = false;
      const pending = post(VALID).finally(() => (settled = true));

      await vi.advanceTimersByTimeAsync(14_999);
      expect(settled).toBe(false);
      await vi.advanceTimersByTimeAsync(1);

      const body = await expectError(await pending, 502, 'INTERNAL_ERROR');
      expect(logError).toHaveBeenCalledWith(
        expect.any(String),
        expect.objectContaining({
          requestId: body.requestId,
          cause: expect.stringContaining('TimeoutError'),
        }),
      );
    },
  );

  it.each([
    ['a 200 outside the contract', () => apiReplies(200, { suggestions: [] })],
    [
      'an error status outside the contract',
      () => apiReplies(503, apiError('INTERNAL_ERROR')),
    ],
    [
      'a 500 with JSON that is not ours',
      () => apiReplies(500, { message: 'Internal error' }),
    ],
    [
      'a 500 with a body that is not ours',
      () =>
        fetchMock.mockResolvedValueOnce(
          new Response('<html>Internal error</html>', { status: 500 }),
        ),
    ],
  ])('answers 502 and logs it when the API sends %s', async (_, reply) => {
    reply();

    const body = await expectError(await post(VALID), 502, 'INTERNAL_ERROR');

    expect(logError).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({ requestId: body.requestId }),
    );
  });
});
