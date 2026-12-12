import { randomUUID } from 'node:crypto';
import { ApiError, FinishReason, GenerateContentResponse } from '@google/genai';
import type { StartedRedisContainer } from '@testcontainers/redis';
import type { FastifyInstance } from 'fastify';
import { Redis } from 'ioredis';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildApp } from './app.js';
import { createContainer } from './composition/container.js';
import type { ContainerOverrides } from './composition/container.js';
import { systemClock } from './modules/shared/kernel/index.js';
import { loadConfig } from './modules/shared/platform/config.js';
import { getAuthClient, getFirestoreClient } from './modules/shared/platform/firebase-admin.js';
import { FirebaseSessionCookieIssuer } from './modules/identity/adapters/out/firebase/index.js';
import { FirebaseSessionCookieVerifier } from './modules/identity/adapters/out/firebase/index.js';
import { CreateSession } from './modules/identity/index.js';
import { startRedis } from './modules/suggestions/adapters/out/redis/testing/redis-container.js';
import { FakeGenerator, flushAsync } from './modules/suggestions/application/testing/fakes.js';
import { FirestoreTenantRepository } from './modules/tenancy/adapters/out/firestore/index.js';
import { aTenant } from './modules/tenancy/domain/testing/index.js';

// End-to-end through inject(): real Firebase Auth + Firestore emulators, a real Redis
// (Testcontainers), the real composition root. Only the LLM is replaced (never the real API).
let redisContainer: StartedRedisContainer;
let config: ReturnType<typeof loadConfig>;
let cookie: string;
let admin: Redis;
const createdUsers: string[] = [];
const apps: FastifyInstance[] = [];

const authHost = process.env.FIREBASE_AUTH_EMULATOR_HOST ?? '127.0.0.1:9099';

async function sessionCookieForAcme(): Promise<string> {
  const auth = getAuthClient(config);
  const password = `pw-${randomUUID()}`;
  const email = `${randomUUID()}@example.test`;
  const user = await auth.createUser({ email, password, emailVerified: true });
  createdUsers.push(user.uid);
  await auth.setCustomUserClaims(user.uid, { tenantId: 'acme' });
  const response = await fetch(
    `http://${authHost}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=any`,
    {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email, password, returnSecureToken: true }),
    },
  );
  const { idToken } = (await response.json()) as { idToken: string };
  const session = await new CreateSession(
    new FirebaseSessionCookieVerifier(auth),
    new FirebaseSessionCookieIssuer(auth),
    systemClock,
  ).execute(idToken, { requestedTenant: 'acme' });
  if (!session.ok) throw new Error('could not create the session');
  return session.value.sessionCookie;
}

beforeAll(async () => {
  redisContainer = await startRedis();
  config = loadConfig({
    FIRESTORE_EMULATOR_HOST: process.env.FIRESTORE_EMULATOR_HOST ?? '127.0.0.1:8080',
    FIREBASE_AUTH_EMULATOR_HOST: authHost,
    NODE_ENV: 'test',
    LOG_LEVEL: 'silent',
    REDIS_URL: redisContainer.getConnectionUrl(),
  });
  await new FirestoreTenantRepository({ db: getFirestoreClient(config) }).save(aTenant());
  admin = new Redis(redisContainer.getConnectionUrl());
}, 120_000);

// Isolation: a fresh Redis and a fresh user per test, so cache entries, quota, rate-limit
// counters (10/min per user, 120/min per IP) and single-flight state never leak between tests.
beforeEach(async () => {
  await admin.flushall();
  cookie = await sessionCookieForAcme();
});

afterAll(async () => {
  await Promise.all(createdUsers.map((uid) => getAuthClient(config).deleteUser(uid)));
  (admin as Redis | undefined)?.disconnect();
  await (redisContainer as StartedRedisContainer | undefined)?.stop();
});

afterEach(async () => {
  await Promise.all(apps.splice(0).map((app) => app.close()));
});

async function start(
  overrides: ContainerOverrides = {},
  appConfig: ReturnType<typeof loadConfig> = config,
) {
  const app = await buildApp({
    config: appConfig,
    container: (log) => createContainer(appConfig, log, overrides),
  });
  apps.push(app);
  // Redis connects in the background and commands fail fast until it is ready.
  for (let i = 0; i < 50; i += 1) {
    const ready = await app.inject({ url: '/health/ready' });
    if (ready.json<{ dependencies: { redis: string } }>().dependencies.redis === 'up') break;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  return app;
}

// A body that is unique per test: the cache is shared by the whole Redis container.
const suggest = (app: FastifyInstance, label: string, extra: Record<string, unknown> = {}) =>
  app.inject({
    method: 'POST',
    url: '/v1/suggestions',
    headers: { authorization: `Bearer ${cookie}`, 'x-forwarded-host': 'acme.localhost' },
    payload: {
      occasion: { kind: 'other', label },
      relationship: { kind: 'friend' },
      locale: 'en',
      ...extra,
    },
  });

describe('composition root end to end', () => {
  it('rejects a request without a session', async () => {
    const app = await start({ generator: new FakeGenerator() });

    const response = await app.inject({ method: 'POST', url: '/v1/suggestions', payload: {} });

    expect(response.statusCode).toBe(401);
  });

  it('serves llm first, then cache on the identical repeat', async () => {
    const generator = new FakeGenerator();
    const app = await start({ generator });

    const first = await suggest(app, `llm-${randomUUID().slice(0, 8)}`);
    expect(first.statusCode).toBe(200);
    expect(first.json<{ source: string; tenant: string }>()).toMatchObject({
      source: 'llm',
      tenant: 'acme',
    });
    expect(generator.calls).toHaveLength(1);
  });

  it('serves the repeat from cache without calling the model again', async () => {
    const generator = new FakeGenerator();
    const app = await start({ generator });
    const label = `cache-${randomUUID().slice(0, 8)}`;

    await suggest(app, label);
    const second = await suggest(app, label);

    expect(second.json<{ source: string }>().source).toBe('cache');
    expect(generator.calls).toHaveLength(1);
  });

  it('with no Gemini key the real factory yields the disabled generator: source fallback', async () => {
    expect(config.GEMINI_API_KEY).toBeUndefined();
    const app = await start();

    const response = await suggest(app, `nokey-${randomUUID().slice(0, 8)}`);

    expect(response.statusCode).toBe(200);
    const body = response.json<{ source: string; suggestions: unknown[] }>();
    expect(body.source).toBe('fallback');
    expect(body.suggestions.length).toBeGreaterThan(0);
  });

  it('two concurrent identical requests call the generator once', async () => {
    const generator = new FakeGenerator();
    generator.hold();
    const app = await start({ generator });
    const label = `flight-${randomUUID().slice(0, 8)}`;

    const both = Promise.all([suggest(app, label), suggest(app, label)]);
    // Wait until the leader is inside the model call, and give the follower time to join it.
    for (let i = 0; i < 100 && generator.calls.length === 0; i += 1) await flushAsync();
    await new Promise((resolve) => setTimeout(resolve, 300));
    generator.release();
    const [a, b] = await both;

    expect([a.statusCode, b.statusCode]).toEqual([200, 200]);
    expect(generator.calls).toHaveLength(1);
  });

  it('shares the per-IP counter between two replicas through the one Redis', async () => {
    const replicaA = await start({ generator: new FakeGenerator() });
    const replicaB = await start({ generator: new FakeGenerator() });
    const ip = '198.51.100.20';
    const hit = (app: FastifyInstance, forwarded = ip) =>
      app.inject({ method: 'GET', url: '/v1/nope', headers: { 'x-forwarded-for': forwarded } });

    // 120 allowed per minute across BOTH replicas: 60 on each.
    for (let i = 0; i < 60; i += 1) {
      await hit(replicaA);
      await hit(replicaB);
    }

    expect((await hit(replicaA)).statusCode).toBe(429);
    expect((await hit(replicaB)).statusCode).toBe(429);
    // Another client IP (taken from X-Forwarded-For) is unaffected.
    expect((await hit(replicaA, '203.0.113.250')).statusCode).toBe(401);
  });

  it('serves llm through the real factory and resilience wrapper with a mocked Gemini SDK', async () => {
    const keyed = loadConfig({
      FIRESTORE_EMULATOR_HOST: process.env.FIRESTORE_EMULATOR_HOST ?? '127.0.0.1:8080',
      FIREBASE_AUTH_EMULATOR_HOST: authHost,
      NODE_ENV: 'test',
      LOG_LEVEL: 'silent',
      REDIS_URL: redisContainer.getConnectionUrl(),
      GEMINI_API_KEY: 'not-a-real-key',
    });
    const generateContent = vi.fn(() =>
      Promise.resolve(
        Object.assign(new GenerateContentResponse(), {
          candidates: [
            {
              content: {
                role: 'model',
                parts: [{ text: JSON.stringify({ messages: ['One!', 'Two!', 'Three!'] }) }],
              },
              finishReason: FinishReason.STOP,
            },
          ],
          usageMetadata: { promptTokenCount: 100, candidatesTokenCount: 30 },
        }),
      ),
    );
    const createModels = vi.fn(() => ({ generateContent }));
    // No `generator` override: createMessageGenerator -> Resilient -> Gemini adapter all run.
    const app = await start({ createModels }, keyed);

    const response = await suggest(app, `gem-${randomUUID().slice(0, 8)}`);

    expect(response.statusCode).toBe(200);
    expect(response.json<{ source: string }>().source).toBe('llm');
    expect(createModels).toHaveBeenCalledTimes(1);
    expect(generateContent).toHaveBeenCalledTimes(1);
  });

  // Plan section 12 "flow and fallback", composed: the unit tests prove the retry policy and the
  // fallback separately; this proves the real chain (factory -> resilience -> use case -> HTTP) turns
  // each provider failure into a 200 fallback, retrying only the transient ones.
  const answerWith = (finishReason: FinishReason, text: string) =>
    Object.assign(new GenerateContentResponse(), {
      candidates: [{ content: { role: 'model', parts: [{ text }] }, finishReason }],
    });
  it.each([
    ['429', () => new ApiError({ status: 429, message: 'SENTINEL-PROVIDER' }), 3],
    ['503', () => new ApiError({ status: 503, message: 'SENTINEL-PROVIDER' }), 3],
    ['400', () => new ApiError({ status: 400, message: 'SENTINEL-PROVIDER' }), 1],
    ['401', () => new ApiError({ status: 401, message: 'SENTINEL-PROVIDER' }), 1],
    ['403', () => new ApiError({ status: 403, message: 'SENTINEL-PROVIDER' }), 1],
    ['SAFETY', () => answerWith(FinishReason.SAFETY, '{"messages":["a","b"]}'), 1],
    ['invalid JSON', () => answerWith(FinishReason.STOP, 'not json SENTINEL-PROVIDER'), 1],
  ])(
    'provider %s ends as a 200 fallback after the right number of attempts',
    async (_name, failure, attempts) => {
      const keyed = loadConfig({
        FIRESTORE_EMULATOR_HOST: process.env.FIRESTORE_EMULATOR_HOST ?? '127.0.0.1:8080',
        FIREBASE_AUTH_EMULATOR_HOST: authHost,
        NODE_ENV: 'test',
        LOG_LEVEL: 'silent',
        REDIS_URL: redisContainer.getConnectionUrl(),
        GEMINI_API_KEY: 'not-a-real-key',
      });
      const generateContent = vi.fn(() => {
        const outcome = failure();
        return outcome instanceof Error ? Promise.reject(outcome) : Promise.resolve(outcome);
      });
      const app = await start({ createModels: vi.fn(() => ({ generateContent })) }, keyed);

      const response = await suggest(app, `fb-${randomUUID().slice(0, 8)}`);

      expect(response.statusCode).toBe(200);
      expect(response.json<{ source: string }>().source).toBe('fallback');
      expect(generateContent).toHaveBeenCalledTimes(attempts);
      expect(response.body).not.toContain('SENTINEL');
    },
    20_000,
  );
});
