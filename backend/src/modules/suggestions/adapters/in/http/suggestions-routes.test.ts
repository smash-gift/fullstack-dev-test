import Fastify from 'fastify';
import type { FastifyInstance } from 'fastify';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { err, ok } from '../../../../shared/kernel/index.js';
import type { TenantContext } from '../../../../shared/kernel/index.js';
import type { SuggestMessagesOutput } from '../../../application/suggest-messages-dto.js';
import { makeInput } from '../../../application/testing/fakes.js';
import { HttpError } from '../../../../shared/platform/http-error.js';
import { suggestionsRoutes } from './suggestions-routes.js';

const OUTPUT: SuggestMessagesOutput = {
  requestId: 'req-1',
  tenant: 'acme',
  source: 'llm',
  suggestions: [{ id: 's1', text: 'Happy birthday!' }],
};
const VALID = {
  occasion: { kind: 'birthday' },
  relationship: { kind: 'other', label: 'Neighbour' },
  locale: 'pt-BR',
};

const defaultContext = (): TenantContext => ({
  tenant: makeInput().tenant,
  userId: 'user-1',
});

describe('POST /v1/suggestions', () => {
  let app: FastifyInstance;
  const execute = vi.fn();

  // Stands in for the real auth plugin (3.3): decorates the request the same way.
  async function build(context: TenantContext | null = defaultContext(), authError?: Error) {
    app = Fastify({ genReqId: (req) => String(req.headers['x-request-id'] ?? 'gen-1') });
    app.decorateRequest('tenantContext', undefined);
    app.addHook('onRequest', (req, _reply, done) => {
      req.tenantContext = context ?? undefined;
      done(authError);
    });
    await app.register(suggestionsRoutes, { suggestMessages: { execute } });
  }
  const post = (payload: unknown, headers: Record<string, string> = {}) =>
    app.inject({ method: 'POST', url: '/v1/suggestions', payload: payload as object, headers });

  afterEach(async () => {
    execute.mockReset();
    await app.close();
  });

  it('returns 200 with the use case output and maps the body to domain input', async () => {
    execute.mockResolvedValue(ok(OUTPUT));
    await build();

    const response = await post({ ...VALID, regenerate: true });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual(OUTPUT);
    const input = execute.mock.calls[0]?.[0] as ReturnType<typeof makeInput>;
    expect(input.occasion.kind).toBe('birthday');
    expect(input.relationship.label).toBe('Neighbour');
    expect(input.locale.value).toBe('pt-BR');
    expect(input.regenerate).toBe(true);
    expect(input.userId).toBe('user-1');
  });

  it('defaults regenerate to false', async () => {
    execute.mockResolvedValue(ok(OUTPUT));
    await build();
    await post(VALID);
    expect((execute.mock.calls[0]?.[0] as { regenerate: boolean }).regenerate).toBe(false);
  });

  it('ignores a tenantId sent in the body, query or headers', async () => {
    execute.mockResolvedValue(ok(OUTPUT));
    await build();

    const response = await app.inject({
      method: 'POST',
      url: '/v1/suggestions?tenantId=evil',
      payload: { ...VALID, tenantId: 'evil' },
      headers: { 'x-tenant-id': 'evil' },
    });

    expect(response.statusCode).toBe(200);
    const input = execute.mock.calls[0]?.[0] as ReturnType<typeof makeInput>;
    expect(input.tenant.id.value).toBe('acme');
    expect(JSON.stringify(input)).not.toContain('evil');
  });

  it.each([
    ['missing occasion', { relationship: VALID.relationship, locale: 'en' }],
    ['wrong type', { ...VALID, locale: 5 }],
    ['regenerate not boolean', { ...VALID, regenerate: 'yes' }],
    ['unsupported locale', { ...VALID, locale: 'fr' }],
    ['unknown occasion kind', { ...VALID, occasion: { kind: 'party' } }],
    ['other without label', { ...VALID, occasion: { kind: 'other' } }],
    ['label with prompt delimiter', { ...VALID, occasion: { kind: 'other', label: '<b>x' } }],
  ])('returns 400 VALIDATION_ERROR for %s', async (_name, body) => {
    await build();

    const response = await post(body, { 'x-request-id': 'abc-123' });

    expect(response.statusCode).toBe(400);
    const json = response.json<{ requestId: string; error: { code: string; message: string } }>();
    expect(json.error.code).toBe('VALIDATION_ERROR');
    expect(json.requestId).toBe('abc-123');
    expect(Object.keys(json).sort()).toEqual(['error', 'requestId']);
    expect(response.body).not.toMatch(/\bat .*\.(ts|js):\d+|stack/);
    // The submitted value must never be echoed back.
    expect(response.body).not.toContain('<b>x');
    expect(execute).not.toHaveBeenCalled();
  });

  it('returns 400 VALIDATION_ERROR for malformed JSON without leaking parser details', async () => {
    await build();
    const response = await app.inject({
      method: 'POST',
      url: '/v1/suggestions',
      payload: '{"occasion":',
      headers: { 'content-type': 'application/json' },
    });
    expect(response.statusCode).toBe(400);
    expect(response.json<{ error: { code: string } }>().error.code).toBe('VALIDATION_ERROR');
    expect(response.body).not.toMatch(/JSON|position|Unexpected/);
  });

  it('returns 413 PAYLOAD_TOO_LARGE from the route limit, with the app limit left at default', async () => {
    await build();
    const response = await post({ ...VALID, pad: 'x'.repeat(17 * 1024) });
    expect(response.statusCode).toBe(413);
    expect(response.json<{ error: { code: string } }>().error.code).toBe('PAYLOAD_TOO_LARGE');
  });

  it('returns 415 UNSUPPORTED_MEDIA_TYPE for a non-JSON body', async () => {
    await build();
    const response = await app.inject({
      method: 'POST',
      url: '/v1/suggestions',
      payload: 'hello',
      headers: { 'content-type': 'application/xml' },
    });
    expect(response.statusCode).toBe(415);
    expect(response.json<{ error: { code: string } }>().error.code).toBe('UNSUPPORTED_MEDIA_TYPE');
  });

  it.each([
    [401, 'UNAUTHORIZED'],
    [403, 'TENANT_INACTIVE'],
    [503, 'AUTH_UNAVAILABLE'],
  ])('passes an HttpError %i from an auth hook through with its code', async (status, code) => {
    await build(defaultContext(), new HttpError(status, code, 'auth says no'));
    const response = await post(VALID);
    expect(response.statusCode).toBe(status);
    expect(response.json<{ error: { code: string } }>().error.code).toBe(code);
    expect(execute).not.toHaveBeenCalled();
  });

  it('does not trust a foreign error that merely carries statusCode 401', async () => {
    await build(defaultContext(), Object.assign(new Error('sdk says 401'), { statusCode: 401 }));
    const response = await post(VALID);
    expect(response.statusCode).toBe(500);
    expect(response.json<{ error: { code: string } }>().error.code).toBe('INTERNAL_ERROR');
    expect(response.body).not.toContain('sdk says');
  });

  it.each([
    [119.4, '120'],
    [0, '1'],
    [-5, '1'],
  ])('sends Retry-After as a positive integer (%d -> %s)', async (seconds, header) => {
    execute.mockResolvedValue(err({ code: 'QUOTA_EXCEEDED', retryAfterSeconds: seconds }));
    await build();
    const response = await post(VALID);
    expect(response.headers['retry-after']).toBe(header);
  });

  it.each([
    ['__proto__', '{"__proto__":{"x":1},"occasion":{"kind":"birthday"}}'],
    ['constructor', '{"constructor":{"prototype":{}},"locale":"en"}'],
  ])('rejects a %s body safely with 400', async (_name, raw) => {
    await build();
    const response = await app.inject({
      method: 'POST',
      url: '/v1/suggestions',
      payload: raw,
      headers: { 'content-type': 'application/json' },
    });
    expect(response.statusCode).toBe(400);
    expect(({} as Record<string, unknown>).x).toBeUndefined();
  });

  it('returns 429 QUOTA_EXCEEDED with Retry-After', async () => {
    execute.mockResolvedValue(err({ code: 'QUOTA_EXCEEDED', retryAfterSeconds: 120 }));
    await build();
    const response = await post(VALID);
    expect(response.statusCode).toBe(429);
    expect(response.headers['retry-after']).toBe('120');
    expect(response.json<{ error: { code: string } }>().error.code).toBe('QUOTA_EXCEEDED');
  });

  it('returns 500 INTERNAL_ERROR without stack or the original message', async () => {
    execute.mockRejectedValue(new Error('gemini key AIza-secret failed'));
    await build();
    const response = await post(VALID);
    expect(response.statusCode).toBe(500);
    expect(response.json<{ error: { code: string } }>().error.code).toBe('INTERNAL_ERROR');
    expect(response.body).not.toMatch(/AIza|stack|\.ts:/);
  });

  it('returns 401 when no tenant context was set by an auth plugin', async () => {
    await build(null);
    const response = await post(VALID);
    expect(response.statusCode).toBe(401);
    expect(response.json<{ error: { code: string } }>().error.code).toBe('UNAUTHORIZED');
    expect(execute).not.toHaveBeenCalled();
  });
});
