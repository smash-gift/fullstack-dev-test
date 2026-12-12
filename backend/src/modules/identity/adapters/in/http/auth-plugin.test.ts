import Fastify from 'fastify';
import type { FastifyInstance } from 'fastify';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { TenantId, err, ok } from '../../../../shared/kernel/index.js';
import type { TenantContext } from '../../../../shared/kernel/index.js';
import { envelopeErrorHandler } from '../../../../shared/platform/http-error.js';
import type { AuthFailure } from '../../../index.js';
import { authPlugin } from './auth-plugin.js';

const contextFor = (slug: string): TenantContext => {
  const id = TenantId.create(slug);
  if (!id.ok) throw new Error('bad test tenant id');
  return {
    tenant: {
      id: id.value,
      configVersion: 'v1',
      brandVoice: 'warm',
      tone: 'friendly',
      monthlyQuota: 50,
    },
    userId: 'user-1',
  };
};

const errorCode = (response: { json: () => unknown }): string =>
  (response.json() as { error: { code: string } }).error.code;

describe('auth plugin', () => {
  let app: FastifyInstance;
  const execute = vi.fn();

  async function build() {
    app = Fastify();
    app.setErrorHandler(envelopeErrorHandler);
    await app.register(authPlugin, { authenticate: { execute } });
    app.get('/v1/protected', (request) => ({
      tenantId: request.tenantContext?.tenant.id.value,
      userId: request.tenantContext?.userId,
    }));
    app.post('/v1/protected', (request) => ({ tenantId: request.tenantContext?.tenant.id.value }));
    app.get('/health/live', () => ({ status: 'ok' }));
    app.post('/v1/auth/session', () => ({ ok: true }));
    app.get('/v1/auth/me', () => ({ secret: true }));
    app.get('/healthz-admin', () => ({ secret: true }));
  }
  const get = (headers: Record<string, string>, url = '/v1/protected') =>
    app.inject({ method: 'GET', url, headers });
  const asAcme = { authorization: 'Bearer cookie-1', 'x-forwarded-host': 'acme.localhost:3000' };
  const fail = (failure: AuthFailure) => execute.mockResolvedValue(err(failure));

  afterEach(async () => {
    execute.mockReset();
    await app.close();
  });

  it('401 without an Authorization header, without calling AuthenticateRequest with a cookie', async () => {
    fail({ code: 'unauthenticated' });
    await build();
    const response = await get({ 'x-forwarded-host': 'acme.localhost' });
    expect(response.statusCode).toBe(401);
    expect(errorCode(response)).toBe('UNAUTHORIZED');
    expect(execute).toHaveBeenCalledWith(undefined);
  });

  it('401 for a malformed bearer value', async () => {
    fail({ code: 'unauthenticated' });
    await build();
    const response = await get({
      authorization: 'Basic abc',
      'x-forwarded-host': 'acme.localhost',
    });
    expect(response.statusCode).toBe(401);
    expect(execute).toHaveBeenCalledWith(undefined);
  });

  it('401 for an invalid or expired cookie', async () => {
    fail({ code: 'unauthenticated' });
    await build();
    const response = await get(asAcme);
    expect(response.statusCode).toBe(401);
    expect(execute).toHaveBeenCalledWith('cookie-1');
  });

  it('403 TENANT_INACTIVE for an inactive tenant', async () => {
    fail({ code: 'forbidden', reason: 'tenant-inactive' });
    await build();
    const response = await get(asAcme);
    expect(response.statusCode).toBe(403);
    expect(errorCode(response)).toBe('TENANT_INACTIVE');
  });

  it.each(['tenant-not-found', 'tenant-record-invalid', 'tenant-claim-invalid'] as const)(
    '403 FORBIDDEN for %s',
    async (reason) => {
      fail({ code: 'forbidden', reason });
      await build();
      const response = await get(asAcme);
      expect(response.statusCode).toBe(403);
      expect(errorCode(response)).toBe('FORBIDDEN');
    },
  );

  it('403 when the forwarded subdomain differs from the claim', async () => {
    execute.mockResolvedValue(ok(contextFor('acme')));
    await build();
    const response = await get({ ...asAcme, 'x-forwarded-host': 'globex.localhost:3000' });
    expect(response.statusCode).toBe(403);
    expect(errorCode(response)).toBe('FORBIDDEN');
  });

  it('403 (fail closed) when X-Forwarded-Host is missing or unparseable', async () => {
    execute.mockResolvedValue(ok(contextFor('acme')));
    await build();
    expect((await get({ authorization: 'Bearer cookie-1' })).statusCode).toBe(403);
    expect((await get({ ...asAcme, 'x-forwarded-host': ':3000' })).statusCode).toBe(403);
  });

  it('503 AUTH_UNAVAILABLE when authentication is down, logging only the cause name and code', async () => {
    fail({ code: 'auth-unavailable', cause: { name: 'FirebaseError', code: 'auth/network' } });
    await build();
    const response = await get(asAcme);
    expect(response.statusCode).toBe(503);
    expect(errorCode(response)).toBe('AUTH_UNAVAILABLE');
  });

  it('200 and the verified context on the happy path, with host case and port ignored', async () => {
    execute.mockResolvedValue(ok(contextFor('acme')));
    await build();
    const response = await get({ ...asAcme, 'x-forwarded-host': 'ACME.localhost:3000' });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ tenantId: 'acme', userId: 'user-1' });
  });

  it('ignores a tenantId smuggled in body, query and headers', async () => {
    execute.mockResolvedValue(ok(contextFor('acme')));
    await build();
    const response = await app.inject({
      method: 'POST',
      url: '/v1/protected?tenantId=globex',
      headers: { ...asAcme, 'x-tenant-id': 'globex', 'content-type': 'application/json' },
      payload: { tenantId: 'globex' },
    });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ tenantId: 'acme' });
  });

  it('leaves health and auth routes public', async () => {
    await build();
    expect((await get({}, '/health/live')).statusCode).toBe(200);
    const login = await app.inject({ method: 'POST', url: '/v1/auth/session', payload: {} });
    expect(login.statusCode).toBe(200);
    expect(execute).not.toHaveBeenCalled();
  });

  it('keeps /health/live and /health/ready public but not look-alike paths', async () => {
    fail({ code: 'unauthenticated' });
    await build();
    app.get('/health/ready', () => ({ status: 'ok' }));
    expect((await get({}, '/health/live')).statusCode).toBe(200);
    expect((await get({}, '/healthz-admin')).statusCode).toBe(401);
    expect((await get({}, '/v1/auth/me')).statusCode).toBe(401);
    expect(execute).toHaveBeenCalledTimes(2);
  });

  it('answers 401 (not 404) for an unmatched path without a session', async () => {
    fail({ code: 'unauthenticated' });
    await build();
    expect((await get({}, '/v1/nope')).statusCode).toBe(401);
  });

  it.each(['globex.localhost, acme.localhost', 'globex.acme.localhost'])(
    '403 for a host-injection attempt: %s',
    async (host) => {
      execute.mockResolvedValue(ok(contextFor('acme')));
      await build();
      expect((await get({ ...asAcme, 'x-forwarded-host': host })).statusCode).toBe(403);
    },
  );

  it('uses the first value of a repeated X-Forwarded-Host header', async () => {
    execute.mockResolvedValue(ok(contextFor('acme')));
    await build();
    const response = await app.inject({
      method: 'GET',
      url: '/v1/protected',
      headers: {
        authorization: 'Bearer cookie-1',
        'x-forwarded-host': ['acme.localhost', 'globex.localhost'],
      },
    });
    expect(response.statusCode).toBe(200);
  });

  it('answers 500 (no access) when authenticate throws a programming error', async () => {
    execute.mockRejectedValue(new TypeError('bug'));
    await build();
    const response = await get(asAcme);
    expect(response.statusCode).toBe(500);
    expect(errorCode(response)).toBe('INTERNAL_ERROR');
  });

  it('logs only the cause name and code on 503, never message, stack or credentials', async () => {
    const lines: string[] = [];
    app = Fastify({
      logger: { level: 'error', stream: { write: (l: string) => void lines.push(l) } },
    });
    app.setErrorHandler(envelopeErrorHandler);
    await app.register(authPlugin, { authenticate: { execute } });
    app.get('/v1/protected', () => ({}));
    execute.mockResolvedValue(
      err({ code: 'auth-unavailable', cause: { name: 'FirebaseError', code: 'auth/network' } }),
    );
    await get({ authorization: 'Bearer secret-cookie', 'x-forwarded-host': 'acme.localhost' });
    const line = lines.map((l) => JSON.parse(l) as Record<string, unknown>).find((l) => l.errName);
    expect(line).toMatchObject({ errName: 'FirebaseError', errCode: 'auth/network' });
    const all = lines.join('');
    expect(all).not.toContain('secret-cookie');
    expect(all).not.toContain('stack');
  });

  it('rejects before parsing the body (no 413 for an unauthenticated oversized request)', async () => {
    fail({ code: 'unauthenticated' });
    await build();
    const response = await app.inject({
      method: 'POST',
      url: '/v1/protected',
      headers: { 'content-type': 'application/json' },
      payload: JSON.stringify({ pad: 'x'.repeat(2 * 1024 * 1024) }),
    });
    expect(response.statusCode).toBe(401);
  });
});
