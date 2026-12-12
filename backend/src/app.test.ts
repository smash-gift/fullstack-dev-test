import type { FastifyInstance } from 'fastify';
import { afterEach, describe, expect, it } from 'vitest';
import { buildApp } from './app.js';
import type { AppBaseDeps } from './app.js';
import { ReadinessState } from './modules/health/index.js';
import { loadConfig } from './modules/shared/platform/config.js';

// demo- project (the default) must come with the emulator hosts, see config.ts.
const EMULATORS = {
  FIRESTORE_EMULATOR_HOST: '127.0.0.1:8080',
  FIREBASE_AUTH_EMULATOR_HOST: '127.0.0.1:9099',
};

const config = loadConfig({
  ...EMULATORS,
  NODE_ENV: 'test',
  LOG_LEVEL: 'silent',
  REPLICA_ID: 'replica-a',
});

const apps: FastifyInstance[] = [];
// Platform-level tests: no container on purpose (explicit healthOnly), the wiring has its own file.
async function build(deps: Partial<AppBaseDeps> = {}) {
  const app = await buildApp({ config, healthOnly: true, ...deps });
  apps.push(app);
  return app;
}

function captureLogs() {
  const lines: string[] = [];
  return { lines, stream: { write: (line: string) => void lines.push(line) } };
}

describe('buildApp', () => {
  afterEach(async () => {
    await Promise.all(apps.splice(0).map((app) => app.close()));
  });

  it('serves GET /health/live', async () => {
    const app = await build();

    const response = await app.inject({ method: 'GET', url: '/health/live' });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ status: 'ok', replicaId: 'replica-a' });
  });

  it('answers an unknown route with the envelope and does not echo the query string', async () => {
    const app = await build();

    const response = await app.inject({ method: 'GET', url: '/nope?secret=hunter2' });

    expect(response.statusCode).toBe(404);
    expect(response.json<{ error: { code: string } }>().error.code).toBe('NOT_FOUND');
    expect(response.body).not.toContain('hunter2');
  });

  it('boots without a Gemini key', async () => {
    expect(config.GEMINI_API_KEY).toBeUndefined();
    await expect(buildApp({ config, healthOnly: true })).resolves.toBeDefined();
  });

  it('echoes a safe x-request-id and replaces an unsafe one', async () => {
    const app = await build();

    const safe = await app.inject({
      method: 'GET',
      url: '/health/live',
      headers: { 'x-request-id': 'abc-123' },
    });
    const unsafe = await app.inject({
      method: 'GET',
      url: '/health/live',
      headers: { 'x-request-id': 'bad id\n{"x":1}' },
    });
    const missing = await app.inject({ method: 'GET', url: '/health/live' });

    expect(safe.headers['x-request-id']).toBe('abc-123');
    expect(unsafe.headers['x-request-id']).toMatch(/^[0-9a-f-]{36}$/);
    expect(missing.headers['x-request-id']).toMatch(/^[0-9a-f-]{36}$/);
  });

  it('rejects bodies over 16 KiB with 413', async () => {
    const app = await build();
    // A real POST route: the limit must be exercised on a route that reads the body.
    app.post('/test-body', () => ({ ok: true }));

    const response = await app.inject({
      method: 'POST',
      url: '/test-body',
      headers: { 'content-type': 'application/json' },
      payload: JSON.stringify({ blob: 'x'.repeat(17 * 1024) }),
    });

    expect(response.statusCode).toBe(413);
  });

  it('boots with a blank GEMINI_API_KEY', async () => {
    const blank = loadConfig({ ...EMULATORS, GEMINI_API_KEY: '', LOG_LEVEL: 'silent' });
    const app = await build({ config: blank });

    expect((await app.inject({ url: '/health/live' })).statusCode).toBe(200);
  });

  describe('logging', () => {
    const logConfig = loadConfig({
      ...EMULATORS,
      NODE_ENV: 'test',
      LOG_LEVEL: 'info',
      REPLICA_ID: 'replica-a',
      GEMINI_API_KEY: 'fake-secret-key',
    });

    it('puts replicaId and requestId on every request line and omits the query string', async () => {
      const { lines, stream } = captureLogs();
      const app = await build({ config: logConfig, logStream: stream });

      await app.inject({
        url: '/health/live?q=secret',
        headers: { 'x-request-id': 'req-1', cookie: 'sid=abc', authorization: 'Bearer tok' },
      });

      const requestLines = lines
        .map((l) => JSON.parse(l) as Record<string, unknown>)
        .filter((l) => l.req ?? l.res);
      expect(requestLines).toHaveLength(2);
      for (const line of requestLines) {
        expect(line).toMatchObject({ replicaId: 'replica-a', requestId: 'req-1' });
      }
      expect(requestLines[0]?.req).toEqual({ method: 'GET', url: '/health/live' });
      const output = lines.join('');
      expect(output).not.toContain('secret');
      expect(output).not.toContain('sid=abc');
      expect(output).not.toContain('Bearer tok');
    });

    it('redacts GEMINI_API_KEY at the top level and nested', async () => {
      const { lines, stream } = captureLogs();
      const app = await build({ config: logConfig, logStream: stream });

      app.log.info(logConfig, 'top level');
      app.log.info({ config: logConfig }, 'nested');

      const output = lines.join('');
      expect(output).not.toContain('fake-secret-key');
      expect(output).toContain('[redacted]');
    });
  });
});

describe('buildApp hardening and lifecycle', () => {
  afterEach(async () => {
    await Promise.all(apps.splice(0).map((app) => app.close()));
  });

  it('sets helmet headers with a deny-all CSP', async () => {
    const app = await build();

    const { headers } = await app.inject({ method: 'GET', url: '/health/live' });

    expect(headers['content-security-policy']).toContain("default-src 'none'");
    expect(headers['content-security-policy']).toContain("frame-ancestors 'none'");
    expect(headers['x-content-type-options']).toBe('nosniff');
    expect(headers['x-powered-by']).toBeUndefined();
    // Internal HTTP API behind the BFF/Traefik: TLS ends at the edge, so no HSTS here.
    expect(headers['strict-transport-security']).toBeUndefined();
  });

  it('sends no CORS headers, even for a preflight', async () => {
    const app = await build();

    const response = await app.inject({
      method: 'OPTIONS',
      url: '/health/live',
      headers: { origin: 'https://evil.example', 'access-control-request-method': 'GET' },
    });

    expect(response.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('keeps /health/ready 200 when the Redis probe fails', async () => {
    const app = await build({ probes: { redis: () => Promise.reject(new Error('down')) } });

    const response = await app.inject({ method: 'GET', url: '/health/ready' });

    expect(response.statusCode).toBe(200);
    expect(response.json<{ dependencies: { redis: string } }>().dependencies.redis).toBe('down');
  });

  it('answers /health/ready 503 once the shared readiness state is shutting down', async () => {
    const readiness = new ReadinessState();
    const app = await build({ readiness });
    readiness.beginShutdown();

    const response = await app.inject({ method: 'GET', url: '/health/ready' });

    expect(response.statusCode).toBe(503);
    expect(response.json<{ status: string }>().status).toBe('shutting_down');
  });

  it('runs every closable on close, even when one fails', async () => {
    const closed: string[] = [];
    const app = await build({
      closables: [
        () => Promise.reject(new Error('redis quit failed')),
        () => Promise.resolve(void closed.push('firebase')),
      ],
    });

    await app.close();

    expect(closed).toEqual(['firebase']);
  });
});
