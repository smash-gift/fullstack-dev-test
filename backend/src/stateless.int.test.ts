import { randomUUID } from 'node:crypto';
import type { StartedRedisContainer } from '@testcontainers/redis';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { Redis } from 'ioredis';
import { buildApp } from './app.js';
import { createContainer } from './composition/container.js';
import { ok } from './modules/shared/kernel/index.js';
import type { Result } from './modules/shared/kernel/index.js';
import { loadConfig } from './modules/shared/platform/config.js';
import { getAuthClient, getFirestoreClient } from './modules/shared/platform/firebase-admin.js';
import { startRedis } from './modules/suggestions/adapters/out/redis/testing/redis-container.js';
import { makeSet } from './modules/suggestions/application/testing/fakes.js';
import type {
  GeneratedMessages,
  GenerationFailure,
  GenerationRequest,
  MessageGenerator,
} from './modules/suggestions/application/ports/message-generator.js';
import { TenantSeedRepository } from './scripts/seed/tenant-seed-repository.js';

// Stateless proof: two independent replicas (each its own buildApp + createContainer, so its own
// single-flight map, breakers and bulkheads, exactly like two processes) behind ONE Redis and the
// emulators. Everything a replica must not keep in memory is shown to work across them: sessions,
// monthly quota, rate limits, the suggestion cache and the generation lock.
//
// The tenant is EXCLUSIVE to this suite with a fresh id per run; the shared acme/globex seed is
// never touched (same approach as tenant-isolation.int.test.ts).

const QUOTA = 3;
const unique = randomUUID().slice(0, 8);
const TENANT = `stl-${unique}`;
const HOST = `${TENANT}.localhost`;

// One recorder shared by both replicas through the container override: a call count across
// replicas is the only way to see whether the lock really spans them. The delay keeps the first
// call in flight long enough for the other replica to arrive while it is still running.
class SharedGenerator implements MessageGenerator {
  promptVersion = 'v1';
  readonly calls: GenerationRequest[] = [];
  delayMs = 0;
  inFlight = 0;
  peakInFlight = 0;

  async generate(
    request: GenerationRequest,
  ): Promise<Result<GeneratedMessages, GenerationFailure>> {
    this.calls.push(request);
    this.inFlight += 1;
    this.peakInFlight = Math.max(this.peakInFlight, this.inFlight);
    if (this.delayMs > 0) await new Promise((resolve) => setTimeout(resolve, this.delayMs));
    this.inFlight -= 1;
    return ok({
      messages: makeSet('LLM one', 'LLM two', 'LLM three'),
      usage: { inputTokens: 10, outputTokens: 5 },
    });
  }
}

const authHost = process.env.FIREBASE_AUTH_EMULATOR_HOST ?? '127.0.0.1:9099';
const firestoreHost = process.env.FIRESTORE_EMULATOR_HOST ?? '127.0.0.1:8080';

let redisContainer: StartedRedisContainer;
// Mutation point: giving replica B a different URL here must break the shared-state tests.
let redisUrlForB: string;
let config: ReturnType<typeof loadConfig>;
let admin: Redis;
let generator: SharedGenerator;
let a: FastifyInstance;
let b: FastifyInstance;
const createdUsers: string[] = [];

const configFor = (redisUrl: string) =>
  loadConfig({
    FIRESTORE_EMULATOR_HOST: firestoreHost,
    FIREBASE_AUTH_EMULATOR_HOST: authHost,
    NODE_ENV: 'test',
    LOG_LEVEL: 'silent',
    REDIS_URL: redisUrl,
  });

async function waitForRedis(app: FastifyInstance): Promise<void> {
  // Redis connects in the background and commands fail fast until it is ready.
  for (let i = 0; i < 50; i += 1) {
    const ready = await app.inject({ url: '/health/ready' });
    if (ready.json<{ dependencies: { redis: string } }>().dependencies.redis === 'up') return;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error('Redis never became ready');
}

async function idTokenForNewUser(): Promise<string> {
  const auth = getAuthClient(config);
  const password = `pw-${randomUUID()}`;
  const email = `${randomUUID()}@example.test`;
  const user = await auth.createUser({ email, password, emailVerified: true });
  createdUsers.push(user.uid);
  await auth.setCustomUserClaims(user.uid, { tenantId: TENANT });
  const response = await fetch(
    `http://${authHost}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=any`,
    {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email, password, returnSecureToken: true }),
    },
  );
  return ((await response.json()) as { idToken: string }).idToken;
}

// The session is minted by the API itself (POST /v1/auth/session), on the replica given.
async function sessionOn(replica: FastifyInstance): Promise<string> {
  const response = await replica.inject({
    method: 'POST',
    url: '/v1/auth/session',
    headers: { 'x-forwarded-host': HOST },
    payload: { idToken: await idTokenForNewUser() },
  });
  expect(response.statusCode).toBe(200);
  return response.json<{ sessionCookie: string }>().sessionCookie;
}

const suggest = (replica: FastifyInstance, cookie: string, label: string) =>
  replica.inject({
    method: 'POST',
    url: '/v1/suggestions',
    headers: { authorization: `Bearer ${cookie}`, 'x-forwarded-host': HOST },
    payload: {
      occasion: { kind: 'other', label },
      relationship: { kind: 'friend' },
      locale: 'en',
    },
  });

const freshLabel = () => `l-${randomUUID().slice(0, 8)}`;
interface Body {
  source: string;
  error?: { code: string };
}

beforeAll(async () => {
  redisContainer = await startRedis();
  redisUrlForB = redisContainer.getConnectionUrl();
  config = configFor(redisContainer.getConnectionUrl());
  await new TenantSeedRepository({ db: getFirestoreClient(config) }).upsert({
    id: TENANT,
    name: `Tenant ${TENANT}`,
    brandVoice: 'Friendly and warm, like a hand-written note from a close friend.',
    defaultTone: 'warm',
    defaultLocale: 'en',
    monthlyQuota: QUOTA,
    fallbackTemplates: [],
    demoUser: { uid: `unused-${TENANT}`, email: `unused@${TENANT}.test` },
  });
  admin = new Redis(redisContainer.getConnectionUrl());
  generator = new SharedGenerator();
  const make = (cfg: ReturnType<typeof loadConfig>) =>
    buildApp({ config: cfg, container: (log) => createContainer(cfg, log, { generator }) });
  a = await make(config);
  b = await make(configFor(redisUrlForB));
  await Promise.all([waitForRedis(a), waitForRedis(b)]);
}, 120_000);

beforeEach(async () => {
  await admin.flushall();
  generator.calls.length = 0;
  generator.delayMs = 0;
  generator.inFlight = 0;
  generator.peakInFlight = 0;
});

afterAll(async () => {
  await Promise.all(createdUsers.map((uid) => getAuthClient(config).deleteUser(uid)));
  (admin as Redis | undefined)?.disconnect();
  // Closing an app also terminates the process-wide Firestore client; closing twice is a no-op.
  await (a as FastifyInstance | undefined)?.close();
  await (b as FastifyInstance | undefined)?.close();
  await (redisContainer as StartedRedisContainer | undefined)?.stop();
});

describe('stateless: two replicas, one Redis', () => {
  it('a session created on A is accepted by B, and logout on B revokes it for A', async () => {
    const cookie = await sessionOn(a);

    expect((await suggest(b, cookie, freshLabel())).statusCode).toBe(200);

    // Revocation time has one-second resolution: a cookie minted in the same second as the
    // logout would still pass (see auth-session.int.test.ts).
    await new Promise((resolve) => setTimeout(resolve, 1100));
    const logout = await b.inject({
      method: 'POST',
      url: '/v1/auth/logout',
      headers: { authorization: `Bearer ${cookie}` },
    });
    expect(logout.statusCode).toBe(204);

    expect((await suggest(a, cookie, freshLabel())).statusCode).toBe(401);
    expect((await suggest(b, cookie, freshLabel())).statusCode).toBe(401);
  });

  it('the monthly quota is one counter: requests split across A and B stop exactly at the limit', async () => {
    const cookie = await sessionOn(a);
    const replicas = [a, b, a];

    for (const replica of replicas) {
      expect((await suggest(replica, cookie, freshLabel())).statusCode).toBe(200);
    }
    // Whichever replica comes next is refused.
    for (const replica of [b, a]) {
      const over = await suggest(replica, cookie, freshLabel());
      expect(over.statusCode).toBe(429);
      expect(over.json<Body>().error?.code).toBe('QUOTA_EXCEEDED');
    }
    expect(generator.calls).toHaveLength(QUOTA);
  });

  // The limiters use 60 s fixed windows (10 per user, 60 per tenant). Cache hits are free for
  // the quota but still count for the limiters, so one body repeated is the cheapest way to
  // spend a rate budget. Every user is created before the first request.
  //
  // The splits are deliberately UNEVEN. If a replica lost Redis it would fall back to a local
  // counter capped at max/2; with an even split that cap would also refuse the request at the
  // limit and the test could not tell the two apart. Here the fallback would refuse A's 6th
  // (user) or 31st (tenant) request, which the tests require to be 200. The Redis counter value
  // is asserted too: it only exists if both replicas wrote to the shared store.
  const redisCount = async (fragment: string): Promise<number | undefined> => {
    const key = (await admin.keys('rl:*')).find((k) => k.includes(fragment));
    return key === undefined ? undefined : Number(await admin.get(key));
  };
  // Each test must stay well inside its 60 s window, or a window roll would hide a defect.
  const MAX_ELAPSED_MS = 30_000;

  it('the per-user rate limit is shared: 8 on A then 2 on B, the 11th is 429', async () => {
    const started = Date.now();
    const cookie = await sessionOn(a);
    const uid = (await getAuthClient(config).verifySessionCookie(cookie)).uid;
    const label = freshLabel();

    for (let i = 0; i < 8; i += 1) {
      expect((await suggest(a, cookie, label)).statusCode).toBe(200);
    }
    for (let i = 0; i < 2; i += 1) {
      expect((await suggest(b, cookie, label)).statusCode).toBe(200);
    }
    const blocked = await suggest(b, cookie, label);
    const blockedOnA = await suggest(a, cookie, label);

    expect(Date.now() - started).toBeLessThan(MAX_ELAPSED_MS);
    for (const response of [blocked, blockedOnA]) {
      expect(response.statusCode).toBe(429);
      expect(response.json<Body>().error?.code).toBe('RATE_LIMITED');
    }
    // The USER limiter refused (the tenant is far from its 60), and both replicas fed one counter.
    expect(await redisCount(`user:${TENANT}:${uid}`)).toBe(12);
    expect(await redisCount(`tenant:${TENANT}`)).toBe(10);
  });

  it('the per-tenant rate limit is shared: 40 on A, 20 on B, the 61st is 429', async () => {
    const started = Date.now();
    const label = freshLabel();
    // 6 users x 10 requests = the 60 per-minute tenant limit, no user over its own limit.
    const cookies = await Promise.all(Array.from({ length: 6 }, () => sessionOn(a)));
    const seventh = await sessionOn(b);
    const seventhUid = (await getAuthClient(config).verifySessionCookie(seventh)).uid;

    for (const [index, cookie] of cookies.entries()) {
      const replica = index < 4 ? a : b;
      for (let i = 0; i < 10; i += 1) {
        expect((await suggest(replica, cookie, label)).statusCode).toBe(200);
      }
    }
    const blocked = await suggest(b, seventh, label);

    expect(Date.now() - started).toBeLessThan(MAX_ELAPSED_MS);
    expect(blocked.statusCode).toBe(429);
    expect(blocked.json<Body>().error?.code).toBe('RATE_LIMITED');
    const blockedOnA = await suggest(a, seventh, label);
    expect(blockedOnA.statusCode).toBe(429);
    // The TENANT limiter refused: the seventh user is far from its own 10, the tenant counter is
    // past 60 and is the sum of what both replicas sent.
    expect(await redisCount(`user:${TENANT}:${seventhUid}`)).toBe(2);
    expect(await redisCount(`tenant:${TENANT}`)).toBe(62);
  }, 90_000);

  it('the cache is shared: a generation on A is served as cache by B', async () => {
    const cookie = await sessionOn(a);
    const label = freshLabel();

    const first = (await suggest(a, cookie, label)).json<Body>();
    const second = (await suggest(b, cookie, label)).json<Body>();

    expect(first.source).toBe('llm');
    expect(second.source).toBe('cache');
    expect(generator.calls).toHaveLength(1);
  });

  it('the generation lock spans replicas: concurrent identical cold requests call the model once', async () => {
    const DELAY_MS = 800;
    generator.delayMs = DELAY_MS;
    const cookie = await sessionOn(a);
    const label = freshLabel();

    const timed = async (replica: FastifyInstance) => {
      const at = Date.now();
      const response = await suggest(replica, cookie, label);
      return { response, elapsed: Date.now() - at };
    };
    const [ra, rb] = await Promise.all([timed(a), timed(b)]);

    expect([ra.response.statusCode, rb.response.statusCode]).toEqual([200, 200]);
    expect(generator.calls).toHaveLength(1);
    expect(generator.peakInFlight).toBe(1);
    // They overlapped: the request that did not generate had to wait out the other one's model
    // call (it cannot be that it simply ran after it, both were fired together), then read the
    // cache the winner wrote.
    const sources = [ra.response.json<Body>().source, rb.response.json<Body>().source];
    expect([...sources].sort()).toEqual(['cache', 'llm']);
    const waiter = sources[0] === 'cache' ? ra : rb;
    expect(waiter.elapsed).toBeGreaterThanOrEqual(DELAY_MS * 0.7);
  });
});
