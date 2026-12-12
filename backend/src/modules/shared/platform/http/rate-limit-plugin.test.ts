import Fastify from 'fastify';
import type { FastifyInstance } from 'fastify';
import { afterEach, describe, expect, it } from 'vitest';
import { TenantId } from '../../kernel/index.js';
import type { TenantContext } from '../../kernel/index.js';
import { envelopeErrorHandler, envelopeNotFoundHandler } from '../http-error.js';
import { rateLimitPlugin } from './rate-limit-plugin.js';
import type { RateLimitPluginOptions } from './rate-limit-plugin.js';

const contextFor = (slug: string, userId: string): TenantContext => {
  const id = TenantId.create(slug);
  if (!id.ok) throw new Error('bad test tenant id');
  return {
    tenant: { id: id.value, configVersion: 'v1', brandVoice: 'w', tone: 't', monthlyQuota: 50 },
    userId,
  };
};

// Large limits by default so each test lowers only the limit it exercises.
const BIG = 1000;
const codeOf = (response: { json: () => unknown }): string =>
  (response.json() as { error: { code: string } }).error.code;

describe('rate limit plugin (in-memory store)', () => {
  let app: FastifyInstance;

  // Stands in for the auth plugin: a verified identity read from `x-test-tenant`/`x-test-user`
  // (test-only transport). Registered BEFORE the rate limit plugin like in the real app, so the
  // preHandler limits see the context. Public routes get no context, as in the real hook.
  async function build(
    options: Partial<RateLimitPluginOptions> = {},
    fastifyOptions: { trustProxy?: boolean } = {},
  ) {
    app = Fastify(fastifyOptions);
    app.setErrorHandler(envelopeErrorHandler);
    app.setNotFoundHandler(envelopeNotFoundHandler);
    app.decorateRequest('tenantContext', undefined);
    app.addHook('onRequest', (request, _reply, done) => {
      const tenant = request.headers['x-test-tenant'];
      const user = request.headers['x-test-user'];
      if (typeof tenant === 'string' && typeof user === 'string') {
        request.tenantContext = contextFor(tenant, user);
      }
      done();
    });
    await app.register(rateLimitPlugin, {
      ipMax: BIG,
      authIpMax: BIG,
      tenantMax: BIG,
      userMax: BIG,
      ...options,
    });
    app.get('/health/live', () => ({ ok: true }));
    app.get('/health/ready', () => ({ ok: true }));
    app.post('/v1/auth/session', () => ({ ok: true }));
    app.post('/v1/suggestions', () => ({ ok: true }));
    app.post('/v1/other', () => ({ ok: true }));
    await app.ready();
  }

  const call = (
    url: string,
    headers: Record<string, string> = {},
    remoteAddress = '10.0.0.1',
    payload: object = {},
  ) =>
    app.inject({
      method: url === '/health/live' ? 'GET' : 'POST',
      url,
      headers,
      remoteAddress,
      payload,
    });
  const as = (tenant: string, user: string, extra: Record<string, string> = {}) => ({
    'x-test-tenant': tenant,
    'x-test-user': user,
    ...extra,
  });

  afterEach(async () => {
    await app.close();
  });

  it('limits per IP: 429 RATE_LIMITED with envelope and integer Retry-After >= 1', async () => {
    await build({ ipMax: 2 });
    expect((await call('/v1/suggestions', as('acme', 'u1'))).statusCode).toBe(200);
    expect((await call('/v1/suggestions', as('acme', 'u1'))).statusCode).toBe(200);

    const blocked = await call('/v1/suggestions', as('acme', 'u1'));

    expect(blocked.statusCode).toBe(429);
    expect(codeOf(blocked)).toBe('RATE_LIMITED');
    expect(blocked.json()).toHaveProperty('requestId');
    const retryAfter = Number(blocked.headers['retry-after']);
    expect(Number.isInteger(retryAfter)).toBe(true);
    expect(retryAfter).toBeGreaterThanOrEqual(1);
    expect(retryAfter).toBeLessThanOrEqual(60);
  });

  it('counts IPs independently', async () => {
    await build({ ipMax: 1 });
    expect((await call('/v1/suggestions', {}, '10.0.0.1')).statusCode).toBe(200);
    expect((await call('/v1/suggestions', {}, '10.0.0.2')).statusCode).toBe(200);
    expect((await call('/v1/suggestions', {}, '10.0.0.1')).statusCode).toBe(429);
  });

  it('ignores X-Forwarded-For when trustProxy is off (a spoofed header cannot dodge the limit)', async () => {
    await build({ ipMax: 1 });
    await call('/v1/suggestions', { 'x-forwarded-for': '1.1.1.1' });
    const second = await call('/v1/suggestions', { 'x-forwarded-for': '2.2.2.2' });
    expect(second.statusCode).toBe(429);
  });

  it('keys on the forwarded client IP when trustProxy is on', async () => {
    await build({ ipMax: 1 }, { trustProxy: true });
    await call('/v1/suggestions', { 'x-forwarded-for': '1.1.1.1' });
    const other = await call('/v1/suggestions', { 'x-forwarded-for': '2.2.2.2' });
    const same = await call('/v1/suggestions', { 'x-forwarded-for': '1.1.1.1' });
    expect(other.statusCode).toBe(200);
    expect(same.statusCode).toBe(429);
  });

  it('limits per user with the verified user id, not a header the client controls', async () => {
    await build({ userMax: 3 });
    for (let i = 0; i < 3; i += 1) {
      // Rotating a spoofable header must not mint fresh buckets.
      const ok = await call(
        '/v1/suggestions',
        as('acme', 'u1', { 'x-user-id': `fake-${String(i)}` }),
      );
      expect(ok.statusCode).toBe(200);
    }
    const blocked = await call('/v1/suggestions', as('acme', 'u1', { 'x-user-id': 'fake-9' }));
    expect(blocked.statusCode).toBe(429);
    expect(codeOf(blocked)).toBe('RATE_LIMITED');
    expect(Number(blocked.headers['retry-after'])).toBeGreaterThanOrEqual(1);
    // Another user of the same tenant is untouched.
    expect((await call('/v1/suggestions', as('acme', 'u2'))).statusCode).toBe(200);
  });

  it('limits per tenant across users; different tenants are independent', async () => {
    await build({ tenantMax: 3 });
    expect((await call('/v1/suggestions', as('acme', 'u1'))).statusCode).toBe(200);
    expect((await call('/v1/suggestions', as('acme', 'u2'))).statusCode).toBe(200);
    expect((await call('/v1/suggestions', as('acme', 'u3'))).statusCode).toBe(200);
    const blocked = await call('/v1/suggestions', as('acme', 'u4'));
    expect(blocked.statusCode).toBe(429);
    expect(codeOf(blocked)).toBe('RATE_LIMITED');
    expect(Number(blocked.headers['retry-after'])).toBeGreaterThanOrEqual(1);
    expect((await call('/v1/suggestions', as('globex', 'u1'))).statusCode).toBe(200);
  });

  it('a tenant id in a header or body does not change the bucket', async () => {
    await build({ tenantMax: 2 });
    const spoof = (n: number) =>
      call(
        '/v1/suggestions',
        as('acme', `u${String(n)}`, { 'x-tenant-id': `other-${String(n)}` }),
        '10.0.0.1',
        {
          tenantId: `other-${String(n)}`,
        },
      );
    expect((await spoof(1)).statusCode).toBe(200);
    expect((await spoof(2)).statusCode).toBe(200);
    expect((await spoof(3)).statusCode).toBe(429);
  });

  it('a user over their limit does not burn the tenant budget', async () => {
    await build({ userMax: 1, tenantMax: 2 });
    expect((await call('/v1/suggestions', as('acme', 'u1'))).statusCode).toBe(200);
    expect((await call('/v1/suggestions', as('acme', 'u1'))).statusCode).toBe(429);
    expect((await call('/v1/suggestions', as('acme', 'u1'))).statusCode).toBe(429);
    expect((await call('/v1/suggestions', as('acme', 'u2'))).statusCode).toBe(200);
  });

  it('rate limits /v1/auth/session (public route) per IP, with its own stricter limit', async () => {
    await build({ authIpMax: 2 });
    expect((await call('/v1/auth/session')).statusCode).toBe(200);
    expect((await call('/v1/auth/session')).statusCode).toBe(200);
    const blocked = await call('/v1/auth/session');
    expect(blocked.statusCode).toBe(429);
    expect(codeOf(blocked)).toBe('RATE_LIMITED');
    // The stricter auth bucket does not throttle the rest of the API.
    expect((await call('/v1/suggestions')).statusCode).toBe(200);
  });

  it('applies tenant/user limits to generation routes only; other routes get the IP limit', async () => {
    await build({ userMax: 1, tenantMax: 1 });
    for (let i = 0; i < 3; i += 1) {
      expect((await call('/v1/other', as('acme', 'u1'))).statusCode).toBe(200);
    }
    // The user budget is untouched: the first generation call still passes.
    expect((await call('/v1/suggestions', as('acme', 'u1'))).statusCode).toBe(200);
    expect((await call('/v1/suggestions', as('acme', 'u1'))).statusCode).toBe(429);
  });

  it('does not apply tenant/user limits to public routes (no verified identity)', async () => {
    await build({ userMax: 1, tenantMax: 1 });
    for (let i = 0; i < 3; i += 1) {
      expect((await call('/v1/auth/session')).statusCode).toBe(200);
    }
  });

  it('exempts /health/* from the per-IP limit so probes never get 429', async () => {
    await build({ ipMax: 1 });
    for (let i = 0; i < 5; i += 1) {
      expect((await call('/health/live')).statusCode).toBe(200);
      expect((await app.inject({ method: 'GET', url: '/health/ready' })).statusCode).toBe(200);
    }
  });

  it('limits unknown paths too (a scanner cannot probe for free)', async () => {
    await build({ ipMax: 1 });
    expect((await call('/nope')).statusCode).toBe(404);
    expect((await call('/nope')).statusCode).toBe(429);
  });
});
