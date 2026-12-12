import type { FastifyInstance } from 'fastify';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { buildApp } from './app.js';
import type { AppBaseDeps, AppContainer } from './app.js';
import { err, ok } from './modules/shared/kernel/index.js';
import type { TenantContext } from './modules/shared/kernel/index.js';
import { loadConfig } from './modules/shared/platform/config.js';
import { aTenant } from './modules/tenancy/domain/testing/index.js';

const config = loadConfig({
  FIRESTORE_EMULATOR_HOST: '127.0.0.1:8080',
  FIREBASE_AUTH_EMULATOR_HOST: '127.0.0.1:9099',
  NODE_ENV: 'test',
  LOG_LEVEL: 'silent',
});

const context = (): TenantContext => {
  const tenant = aTenant();
  return {
    tenant: {
      id: tenant.id,
      configVersion: tenant.configVersion,
      brandVoice: tenant.brandVoice.value,
      tone: tenant.defaultTone.value,
      monthlyQuota: tenant.monthlyQuota,
    },
    userId: 'u1',
  };
};

function fakeContainer(overrides: Partial<AppContainer> = {}) {
  const authenticate = {
    execute: vi.fn((cookie: string | undefined) =>
      Promise.resolve(
        cookie === 'good' ? ok(context()) : err({ code: 'unauthenticated' as const }),
      ),
    ),
  };
  const suggestMessages = { execute: vi.fn() };
  const container: AppContainer = {
    authenticate,
    createSession: { execute: vi.fn() },
    endSession: { execute: vi.fn() },
    suggestMessages,
    ...overrides,
  };
  return { container, authenticate, suggestMessages };
}

const apps: FastifyInstance[] = [];
async function build(container: AppContainer, extra: Partial<AppBaseDeps> = {}) {
  const app = await buildApp({ config, container: () => container, ...extra });
  apps.push(app);
  return app;
}

describe('buildApp composition order', () => {
  afterEach(async () => {
    await Promise.all(apps.splice(0).map((app) => app.close()));
  });

  it('answers 401 on a protected route without a session, and never reaches the use case', async () => {
    const { container, suggestMessages } = fakeContainer();
    const app = await build(container);

    const response = await app.inject({ method: 'POST', url: '/v1/suggestions', payload: {} });

    expect(response.statusCode).toBe(401);
    expect(suggestMessages.execute).not.toHaveBeenCalled();
  });

  it('keeps a route registered after a sibling plugin protected', async () => {
    const { container } = fakeContainer();
    const app = await build(container);
    await app.register((sibling, _options, done) => {
      sibling.get('/v1/later', () => ({ leaked: true }));
      done();
    });

    const anonymous = await app.inject({ method: 'GET', url: '/v1/later' });
    const withSession = await app.inject({
      method: 'GET',
      url: '/v1/later',
      headers: { authorization: 'Bearer good', 'x-forwarded-host': 'acme.localhost' },
    });

    expect(anonymous.statusCode).toBe(401);
    expect(anonymous.body).not.toContain('leaked');
    expect(withSession.statusCode).toBe(200);
  });

  it('answers 401 (not 404) for an unknown path without a session', async () => {
    const app = await build(fakeContainer().container);

    expect((await app.inject({ url: '/v1/nope' })).statusCode).toBe(401);
  });

  it('keeps /health public', async () => {
    const { container, authenticate } = fakeContainer();
    const app = await build(container);

    expect((await app.inject({ url: '/health/live' })).statusCode).toBe(200);
    expect((await app.inject({ url: '/health/ready' })).statusCode).toBe(200);
    expect(authenticate.execute).not.toHaveBeenCalled();
  });

  it('rate-limits before authenticating: a flood gets 429 without verifier calls', async () => {
    const { container, authenticate } = fakeContainer();
    const app = await build(container);
    const call = () => app.inject({ url: '/v1/suggestions', method: 'POST', payload: {} });

    // Default per-IP limit is 120/min: the 121st request is rejected before auth.
    const statuses: number[] = [];
    for (let i = 0; i < 125; i += 1) statuses.push((await call()).statusCode);

    expect(statuses.slice(0, 120).every((s) => s === 401)).toBe(true);
    expect(statuses.slice(120).every((s) => s === 429)).toBe(true);
    expect(authenticate.execute).toHaveBeenCalledTimes(120);
  });

  it('keys the IP limit on X-Forwarded-For (trustProxy), not on the proxy socket', async () => {
    const { container } = fakeContainer();
    const app = await build(container);
    const as = (ip: string) =>
      app.inject({
        url: '/v1/suggestions',
        method: 'POST',
        payload: {},
        headers: { 'x-forwarded-for': ip },
      });
    for (let i = 0; i < 121; i += 1) await as('203.0.113.7');

    expect((await as('203.0.113.7')).statusCode).toBe(429);
    expect((await as('203.0.113.8')).statusCode).toBe(401);
  });

  it('merges container probes and closables into readiness and onClose', async () => {
    const closed: string[] = [];
    const { container } = fakeContainer({
      probes: { redis: () => Promise.resolve() },
      closables: [() => Promise.resolve(void closed.push('c'))],
    });
    const app = await build(container);

    const ready = await app.inject({ url: '/health/ready' });
    await app.close();

    expect(ready.json<{ dependencies: { redis: string } }>().dependencies.redis).toBe('up');
    expect(closed).toEqual(['c']);
  });

  it('ignores a spoofed X-Forwarded-For from an untrusted address (trust is bounded)', async () => {
    const app = await build(fakeContainer().container);
    // 8.8.8.8 is not loopback/private: its XFF must not choose the rate-limit key.
    const spoof = (n: number) =>
      app.inject({
        url: '/v1/suggestions',
        method: 'POST',
        payload: {},
        remoteAddress: '8.8.8.8',
        headers: { 'x-forwarded-for': `203.0.113.${String(n)}` },
      });
    const statuses: number[] = [];
    for (let i = 0; i < 125; i += 1) statuses.push((await spoof(i)).statusCode);

    expect(statuses.slice(120).every((s) => s === 429)).toBe(true);
  });

  it('uses the forwarded client IP from a trusted (private network) proxy', async () => {
    const app = await build(fakeContainer().container);
    const via = (ip: string) =>
      app.inject({
        url: '/v1/suggestions',
        method: 'POST',
        payload: {},
        remoteAddress: '10.1.2.3',
        headers: { 'x-forwarded-for': ip },
      });
    for (let i = 0; i < 121; i += 1) await via('203.0.113.9');

    expect((await via('203.0.113.9')).statusCode).toBe(429);
    expect((await via('203.0.113.10')).statusCode).toBe(401);
  });

  it('builds the object graph once and serves every request with that one use case', async () => {
    const { container, suggestMessages } = fakeContainer();
    suggestMessages.execute.mockResolvedValue(
      ok({ requestId: 'r', tenant: 'acme', source: 'llm', suggestions: [] }),
    );
    const factory = vi.fn(() => container);
    const app = await buildApp({ config, container: factory });
    apps.push(app);
    const post = () =>
      app.inject({
        method: 'POST',
        url: '/v1/suggestions',
        headers: { authorization: 'Bearer good', 'x-forwarded-host': 'acme.localhost' },
        payload: {
          occasion: { kind: 'birthday' },
          relationship: { kind: 'friend' },
          locale: 'en',
        },
      });

    expect((await post()).statusCode).toBe(200);
    expect((await post()).statusCode).toBe(200);

    expect(factory).toHaveBeenCalledTimes(1);
    expect(suggestMessages.execute).toHaveBeenCalledTimes(2);
  });

  it('releases the container resources when registration fails after it was built', async () => {
    const closed = vi.fn(() => Promise.resolve());
    const broken = {
      ...fakeContainer().container,
      closables: [closed],
      get authenticate(): never {
        throw new Error('boom');
      },
    } as AppContainer;

    await expect(buildApp({ config, container: () => broken })).rejects.toThrow('boom');

    expect(closed).toHaveBeenCalledTimes(1);
  });

  it('has no container only when explicitly health-only, and then has no API routes', async () => {
    const app = await buildApp({ config, healthOnly: true });
    apps.push(app);

    expect((await app.inject({ url: '/health/live' })).statusCode).toBe(200);
    expect((await app.inject({ url: '/v1/suggestions', method: 'POST' })).statusCode).toBe(404);
  });
});
