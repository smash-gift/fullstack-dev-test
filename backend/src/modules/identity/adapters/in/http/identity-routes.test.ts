import Fastify from 'fastify';
import type { FastifyInstance } from 'fastify';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { err, ok } from '../../../../shared/kernel/index.js';
import { identityRoutes } from './identity-routes.js';

const CREATED = {
  sessionCookie: 'cookie-value',
  expiresAt: new Date('2026-12-16T12:00:00Z'),
  maxAgeSeconds: 432000,
};

const errorCode = (response: { json: () => unknown }): string =>
  (response.json() as { error: { code: string } }).error.code;

describe('identity routes', () => {
  let app: FastifyInstance;
  const createSession = vi.fn();
  const endSession = vi.fn();

  async function build() {
    app = Fastify();
    await app.register(identityRoutes, {
      createSession: { execute: createSession },
      endSession: { execute: endSession },
    });
  }
  const login = (payload: unknown, host?: string | null) =>
    app.inject({
      method: 'POST',
      url: '/v1/auth/session',
      payload: payload as object,
      headers: host === null ? {} : { 'x-forwarded-host': host ?? 'acme.localhost:3000' },
    });
  const logout = (headers: Record<string, string> = {}) =>
    app.inject({ method: 'POST', url: '/v1/auth/logout', headers });

  afterEach(async () => {
    createSession.mockReset();
    endSession.mockReset();
    await app.close();
  });

  describe('POST /v1/auth/session', () => {
    it('returns the session cookie value and expiry for the BFF to set', async () => {
      createSession.mockResolvedValue(ok(CREATED));
      await build();

      const response = await login({ idToken: 'id-token' });

      expect(response.statusCode).toBe(200);
      expect(response.json()).toEqual({
        sessionCookie: 'cookie-value',
        expiresAt: '2026-12-16T12:00:00.000Z',
        maxAgeSeconds: 432000,
      });
      // The API never sets a browser cookie itself, and the body must not be cached.
      expect(response.headers['set-cookie']).toBeUndefined();
      expect(response.headers['cache-control']).toBe('no-store');
      expect(createSession).toHaveBeenCalledWith('id-token', { requestedTenant: 'acme' });
    });

    it('passes no tenant to the use case when X-Forwarded-Host is missing', async () => {
      createSession.mockResolvedValue(err({ code: 'forbidden', reason: 'tenant-mismatch' }));
      await build();
      const response = await login({ idToken: 'id-token' }, null);
      expect(response.statusCode).toBe(403);
      expect(createSession).toHaveBeenCalledWith('id-token', { requestedTenant: undefined });
    });

    it('returns 403 FORBIDDEN, without naming either tenant, on a workspace mismatch', async () => {
      createSession.mockResolvedValue(err({ code: 'forbidden', reason: 'tenant-mismatch' }));
      await build();
      const response = await login({ idToken: 'id-token' }, 'globex.localhost');
      expect(response.statusCode).toBe(403);
      expect(errorCode(response)).toBe('FORBIDDEN');
      expect(response.body).not.toContain('globex');
    });

    it.each([{}, { idToken: '' }, { idToken: 5 }, { idToken: 'x'.repeat(8193) }])(
      'returns 400 for body %j',
      async (body) => {
        await build();
        const response = await login(body);
        expect(response.statusCode).toBe(400);
        expect(errorCode(response)).toBe('VALIDATION_ERROR');
        expect(createSession).not.toHaveBeenCalled();
      },
    );

    it('returns 401 for a bad token without echoing it', async () => {
      createSession.mockResolvedValue(err({ code: 'unauthenticated' }));
      await build();
      const response = await login({ idToken: 'secret-token' });
      expect(response.statusCode).toBe(401);
      expect(errorCode(response)).toBe('UNAUTHORIZED');
      expect(response.body).not.toContain('secret-token');
    });

    it('returns 401 RECENT_SIGN_IN_REQUIRED for a stale sign-in', async () => {
      createSession.mockResolvedValue(err({ code: 'recent-sign-in-required' }));
      await build();
      const response = await login({ idToken: 't' });
      expect(response.statusCode).toBe(401);
      expect(errorCode(response)).toBe('RECENT_SIGN_IN_REQUIRED');
    });

    it('returns 403 FORBIDDEN for a token without a valid tenant claim', async () => {
      createSession.mockResolvedValue(err({ code: 'forbidden', reason: 'tenant-claim-invalid' }));
      await build();
      const response = await login({ idToken: 't' });
      expect(response.statusCode).toBe(403);
      expect(errorCode(response)).toBe('FORBIDDEN');
    });

    it('returns 503 AUTH_UNAVAILABLE when Firebase Auth is down', async () => {
      createSession.mockResolvedValue(err({ code: 'auth-unavailable' }));
      await build();
      const response = await login({ idToken: 't' });
      expect(response.statusCode).toBe(503);
      expect(errorCode(response)).toBe('AUTH_UNAVAILABLE');
    });
  });

  describe('POST /v1/auth/logout', () => {
    it('returns 204 and passes the bearer cookie to the use case', async () => {
      endSession.mockResolvedValue(ok(undefined));
      await build();
      const response = await logout({ authorization: 'Bearer the-cookie' });
      expect(response.statusCode).toBe(204);
      expect(response.body).toBe('');
      expect(endSession).toHaveBeenCalledWith('the-cookie');
    });

    it('returns 401 when the cookie is rejected', async () => {
      endSession.mockResolvedValue(err({ code: 'unauthenticated' }));
      await build();
      expect((await logout({ authorization: 'Bearer bad' })).statusCode).toBe(401);
    });

    it('accepts the bearer scheme case-insensitively', async () => {
      endSession.mockResolvedValue(ok(undefined));
      await build();
      expect((await logout({ authorization: 'bearer the-cookie' })).statusCode).toBe(204);
      expect(endSession).toHaveBeenCalledWith('the-cookie');
    });

    it('sends no-store on the 204 too', async () => {
      endSession.mockResolvedValue(ok(undefined));
      await build();
      const response = await logout({ authorization: 'Bearer c' });
      expect(response.headers['cache-control']).toBe('no-store');
    });

    it.each(['', 'Basic abc', 'Bearer', 'Bearer '])(
      'treats authorization %j as no cookie',
      async (authorization) => {
        endSession.mockResolvedValue(err({ code: 'unauthenticated' }));
        await build();
        const response = await logout(authorization === '' ? {} : { authorization });
        expect(response.statusCode).toBe(401);
        expect(endSession).toHaveBeenCalledWith(undefined);
      },
    );

    it('returns 503 when Firebase Auth is down', async () => {
      endSession.mockResolvedValue(err({ code: 'auth-unavailable' }));
      await build();
      expect((await logout({ authorization: 'Bearer c' })).statusCode).toBe(503);
    });
  });
});
