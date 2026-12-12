import { randomUUID } from 'node:crypto';
import type { StartedRedisContainer } from '@testcontainers/redis';
import type { FastifyInstance } from 'fastify';
import type { Firestore } from 'firebase-admin/firestore';
import { Redis } from 'ioredis';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from './app.js';
import { createContainer } from './composition/container.js';
import {
  FirebaseSessionCookieIssuer,
  FirebaseSessionCookieVerifier,
} from './modules/identity/adapters/out/firebase/index.js';
import { CreateSession } from './modules/identity/index.js';
import { err, ok, systemClock, TenantId } from './modules/shared/kernel/index.js';
import type { Result } from './modules/shared/kernel/index.js';
import { loadConfig } from './modules/shared/platform/config.js';
import { getAuthClient, getFirestoreClient } from './modules/shared/platform/firebase-admin.js';
import { TenantScopedRepository } from './modules/shared/platform/firestore/tenant-scoped-repository.js';
import { HISTORY_COLLECTION } from './modules/suggestions/adapters/out/firestore/firestore-suggestion-history-repository.js';
import { startRedis } from './modules/suggestions/adapters/out/redis/testing/redis-container.js';
import { makeSet } from './modules/suggestions/application/testing/fakes.js';
import type {
  GeneratedMessages,
  GenerationFailure,
  GenerationRequest,
  MessageGenerator,
} from './modules/suggestions/application/ports/message-generator.js';
import { FirestoreTenantRepository } from './modules/tenancy/adapters/out/firestore/index.js';
import { aTenant } from './modules/tenancy/domain/testing/index.js';
import { unwrap } from './modules/suggestions/domain/testing.js';
import { TenantSeedRepository } from './scripts/seed/tenant-seed-repository.js';
import type { TenantSeed } from './scripts/seed/seed-data.js';

// Black-box tenant isolation through the real app (buildApp + createContainer): Firebase Auth and
// Firestore emulators, a real Redis, real session cookies for users of two tenants.
// Only the LLM is replaced, by a recorder that answers with text naming the tenant it was asked
// for, so a response that crosses tenants shows up in the text itself.
//
// Each describe block covers one kind of data (config, templates, history, cache, quota, rate
// limits); the access-control block covers who may call at all.
//
// The tenants are EXCLUSIVE to this suite and get a fresh id per run (iso-a-xxxx, iso-b-xxxx): the
// real acme/globex seed, which other integration files use in the same emulator run, is never
// touched, and a whole history collection can be asserted on because nobody else writes to it.

const VOICE_A = 'Friendly and warm, like a hand-written note from a close friend.';
const VOICE_B = 'Formal and respectful, courteous vocabulary and complete sentences.';
const QUOTA = 3;

interface Tenant {
  readonly id: string;
  readonly host: string;
  // Uids of the users created for this tenant (for the "only its own users" history checks).
  readonly uids: string[];
}
const unique = randomUUID().slice(0, 8);
const mk = (id: string): Tenant => ({ id, host: `${id}.localhost`, uids: [] });
const A = mk(`iso-a-${unique}`);
const B = mk(`iso-b-${unique}`);
const INACTIVE = mk(`iso-c-${unique}`);

// Same occasion/relationship/locale in both tenants on purpose: the template document id is
// identical (birthday-friend-en), so only the tenant path keeps the two apart. Wedding exists for
// A only: B must fall back to the code default, never to A's document.
const seedFor = (
  t: Tenant,
  voice: string,
  tone: string,
  templates: TenantSeed['fallbackTemplates'],
): TenantSeed => ({
  id: t.id,
  name: `Tenant ${t.id}`,
  brandVoice: voice,
  defaultTone: tone,
  defaultLocale: 'en',
  monthlyQuota: QUOTA,
  fallbackTemplates: templates,
  demoUser: { uid: `unused-${t.id}`, email: `unused@${t.id}.test` },
});
const marker = (t: Tenant) => `${t.id.toUpperCase()}-TEMPLATE`;
const templatesA = (): TenantSeed['fallbackTemplates'] => [
  {
    occasion: 'birthday',
    relationship: 'friend',
    locale: 'en',
    texts: [`${marker(A)} happy birthday to a friend.`, `${marker(A)} cheers to you, friend.`],
  },
  {
    occasion: 'wedding',
    relationship: 'other',
    locale: 'en',
    texts: [`${marker(A)} congratulations on the wedding.`, `${marker(A)} a happy marriage.`],
  },
];
const templatesB = (): TenantSeed['fallbackTemplates'] => [
  {
    occasion: 'birthday',
    relationship: 'friend',
    locale: 'en',
    texts: [`${marker(B)} our compliments on your birthday.`, `${marker(B)} a prosperous year.`],
  },
];
const seedA = () => seedFor(A, VOICE_A, 'warm', templatesA());
const seedB = () => seedFor(B, VOICE_B, 'formal', templatesB());

// Answers with text that names the tenant it was asked for and can be switched to fail, which
// sends the request down the fallback (template) path.
class RecordingGenerator implements MessageGenerator {
  promptVersion = 'v1';
  readonly calls: GenerationRequest[] = [];
  failing = false;

  generate(request: GenerationRequest): Promise<Result<GeneratedMessages, GenerationFailure>> {
    this.calls.push(request);
    if (this.failing) return Promise.resolve(err({ reason: 'unavailable' }));
    const who = request.tenant.id.value.toUpperCase();
    return Promise.resolve(
      ok({
        messages: makeSet(`LLM-${who} one`, `LLM-${who} two`, `LLM-${who} three`),
        usage: { inputTokens: 10, outputTokens: 5 },
      }),
    );
  }

  callsFor(tenant: string): GenerationRequest[] {
    return this.calls.filter((c) => c.tenant.id.value === tenant);
  }
}

// Test-only reader: raw Firestore access is forbidden outside TenantScopedRepository.
class HistoryReader extends TenantScopedRepository {
  // The base constructor is protected; a public one is needed to instantiate it.
  constructor(deps: { readonly db: Firestore }) {
    super(deps.db);
  }
  async read(tenant: string, id: string): Promise<Record<string, unknown> | undefined> {
    const snap = await this.docRefForTrustedTenantId(
      tenantId(tenant),
      HISTORY_COLLECTION,
      id,
    ).get();
    return snap.exists ? snap.data() : undefined;
  }
  async userIds(tenant: string): Promise<string[]> {
    const snap = await this.collectionForTrustedTenantId(
      tenantId(tenant),
      HISTORY_COLLECTION,
    ).get();
    return snap.docs.map((d) => String(d.get('userId')));
  }
}

const tenantId = (value: string): TenantId => unwrap(TenantId.create(value));
const authHost = process.env.FIREBASE_AUTH_EMULATOR_HOST ?? '127.0.0.1:9099';

let redisContainer: StartedRedisContainer;
let config: ReturnType<typeof loadConfig>;
let admin: Redis;
let seeds: TenantSeedRepository;
let tenantRepo: FirestoreTenantRepository;
let history: HistoryReader;
let generator: RecordingGenerator;
let app: FastifyInstance;
const createdUsers: string[] = [];

interface Session {
  readonly cookie: string;
  readonly uid: string;
}

async function userFor(tenant: Tenant): Promise<Session> {
  const auth = getAuthClient(config);
  const password = `pw-${randomUUID()}`;
  const email = `${randomUUID()}@example.test`;
  const user = await auth.createUser({ email, password, emailVerified: true });
  createdUsers.push(user.uid);
  tenant.uids.push(user.uid);
  await auth.setCustomUserClaims(user.uid, { tenantId: tenant.id });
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
  ).execute(idToken, { requestedTenant: tenant.id });
  if (!session.ok) throw new Error('could not create the session');
  return { cookie: session.value.sessionCookie, uid: user.uid };
}

interface SuggestOptions {
  readonly host?: string;
  readonly label?: string;
  readonly occasion?: string;
  readonly relationship?: string;
  readonly extraBody?: Record<string, unknown>;
  readonly query?: string;
  readonly headers?: Record<string, string>;
}

// The label is unique per call unless given: requests never share a cache entry by accident.
const suggest = (who: Session, tenant: Tenant, options: SuggestOptions = {}) =>
  app.inject({
    method: 'POST',
    url: `/v1/suggestions${options.query ?? ''}`,
    headers: {
      authorization: `Bearer ${who.cookie}`,
      'x-forwarded-host': options.host ?? tenant.host,
      ...options.headers,
    },
    payload: {
      occasion:
        options.occasion === undefined
          ? { kind: 'other', label: options.label ?? `l-${randomUUID().slice(0, 8)}` }
          : { kind: options.occasion },
      relationship:
        options.relationship === 'other'
          ? { kind: 'other', label: 'Neighbour' }
          : { kind: options.relationship ?? 'friend' },
      locale: 'en',
      ...options.extraBody,
    },
  });

interface Body {
  requestId: string;
  tenant: string;
  source: string;
  suggestions: { text: string }[];
  error?: { code: string };
}
const texts = (body: Body): string => body.suggestions.map((s) => s.text).join(' | ');
const llmMarker = (t: Tenant) => `LLM-${t.id.toUpperCase()}`;

// History is written after the response (fire-and-forget): poll until it lands.
async function waitForHistory(tenant: Tenant, id: string): Promise<Record<string, unknown>> {
  for (let i = 0; i < 50; i += 1) {
    const doc = await history.read(tenant.id, id);
    if (doc !== undefined) return doc;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error(`history ${id} never appeared under ${tenant.id}`);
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
  const db = getFirestoreClient(config);
  seeds = new TenantSeedRepository({ db });
  tenantRepo = new FirestoreTenantRepository({ db });
  history = new HistoryReader({ db });
  await seeds.upsert(seedA());
  await seeds.upsert(seedB());
  await tenantRepo.save(aTenant({ id: tenantId(INACTIVE.id), status: 'inactive' }));
  admin = new Redis(redisContainer.getConnectionUrl());
  // One app for the whole file: closing it also terminates the process-wide Firestore client the
  // test helpers share, so it is closed once, in afterAll.
  generator = new RecordingGenerator();
  app = await buildApp({
    config,
    container: (log) => createContainer(config, log, { generator }),
  });
  // Redis connects in the background and commands fail fast until it is ready.
  let redisUp = false;
  for (let i = 0; i < 50 && !redisUp; i += 1) {
    const ready = await app.inject({ url: '/health/ready' });
    redisUp = ready.json<{ dependencies: { redis: string } }>().dependencies.redis === 'up';
    if (!redisUp) await new Promise((resolve) => setTimeout(resolve, 100));
  }
  if (!redisUp) throw new Error('Redis never became ready');
}, 120_000);

beforeEach(async () => {
  // Fresh counters, cache entries and locks, and a clean recorder, for every test.
  await admin.flushall();
  generator.calls.length = 0;
  generator.failing = false;
});

afterAll(async () => {
  await Promise.all(createdUsers.map((uid) => getAuthClient(config).deleteUser(uid)));
  (admin as Redis | undefined)?.disconnect();
  await (app as FastifyInstance | undefined)?.close();
  await (redisContainer as StartedRedisContainer | undefined)?.stop();
});

describe('tenant isolation: access control', () => {
  it('a session of one tenant with the other tenant host is 403, both ways', async () => {
    const a = await userFor(A);
    const b = await userFor(B);

    const bOnA = await suggest(b, B, { host: A.host });
    const aOnB = await suggest(a, A, { host: `${B.host}:3000` });

    expect(bOnA.statusCode).toBe(403);
    expect(aOnB.statusCode).toBe(403);
    expect(generator.calls).toHaveLength(0);
  });

  it('an inactive tenant is 403 TENANT_INACTIVE', async () => {
    const c = await userFor(INACTIVE);

    const response = await suggest(c, INACTIVE);

    expect(response.statusCode).toBe(403);
    expect(response.json<Body>().error?.code).toBe('TENANT_INACTIVE');
    expect(generator.calls).toHaveLength(0);
  });

  it('ignores a tenantId in the body, the query and the headers', async () => {
    const a = await userFor(A);

    const response = await suggest(a, A, {
      extraBody: { tenantId: B.id, tenant: { id: B.id } },
      query: `?tenantId=${B.id}&tenant=${B.id}`,
      headers: { 'x-tenant-id': B.id, 'x-tenant': B.id },
    });

    expect(response.statusCode).toBe(200);
    const body = response.json<Body>();
    expect(body.tenant).toBe(A.id);
    expect(generator.callsFor(B.id)).toHaveLength(0);
    expect(generator.callsFor(A.id)).toHaveLength(1);
    await waitForHistory(A, body.requestId);
    expect(await history.read(B.id, body.requestId)).toBeUndefined();
  });
});

describe('tenant isolation: tenant config', () => {
  it('each tenant reaches the generator with its own brand voice, tone and config version', async () => {
    const a = await userFor(A);
    const b = await userFor(B);

    expect((await suggest(a, A)).statusCode).toBe(200);
    expect((await suggest(b, B)).statusCode).toBe(200);

    const [forA] = generator.callsFor(A.id);
    const [forB] = generator.callsFor(B.id);
    expect(generator.calls).toHaveLength(2);
    expect(forA?.tenant.brandVoice).toContain('hand-written note');
    expect(forA?.tenant.tone).toBe('warm');
    expect(forB?.tenant.brandVoice).toContain('Formal and respectful');
    expect(forB?.tenant.tone).toBe('formal');
    expect(forA?.tenant.configVersion).not.toBe(forB?.tenant.configVersion);
    expect(forA?.tenant.brandVoice).not.toContain('Formal');
    expect(forB?.tenant.brandVoice).not.toContain('hand-written');
  });

  it('answers carry only the text generated for the caller tenant', async () => {
    const a = await userFor(A);
    const b = await userFor(B);

    const ra = (await suggest(a, A)).json<Body>();
    const rb = (await suggest(b, B)).json<Body>();

    expect([ra.tenant, rb.tenant]).toEqual([A.id, B.id]);
    expect(texts(ra)).toContain(llmMarker(A));
    expect(texts(ra)).not.toContain(llmMarker(B));
    expect(texts(rb)).toContain(llmMarker(B));
    expect(texts(rb)).not.toContain(llmMarker(A));
  });
});

describe('tenant isolation: fallback templates', () => {
  it('each tenant falls back to its own template under the same document id', async () => {
    generator.failing = true;
    const a = await userFor(A);
    const b = await userFor(B);

    const ra = (await suggest(a, A, { occasion: 'birthday' })).json<Body>();
    const rb = (await suggest(b, B, { occasion: 'birthday' })).json<Body>();

    expect(ra.source).toBe('fallback');
    expect(rb.source).toBe('fallback');
    expect(texts(ra)).toContain(marker(A));
    expect(texts(ra)).not.toContain(marker(B));
    expect(texts(rb)).toContain(marker(B));
    expect(texts(rb)).not.toContain(marker(A));
  });

  it('a template that only tenant A owns is never served to B (code default instead)', async () => {
    generator.failing = true;
    const a = await userFor(A);
    const b = await userFor(B);

    const ra = (await suggest(a, A, { occasion: 'wedding', relationship: 'other' })).json<Body>();
    const rb = (await suggest(b, B, { occasion: 'wedding', relationship: 'other' })).json<Body>();

    expect(texts(ra)).toContain(marker(A));
    expect(rb.source).toBe('fallback');
    expect(rb.suggestions.length).toBeGreaterThan(0);
    expect(texts(rb)).not.toContain(marker(A));
  });
});

describe('tenant isolation: history', () => {
  it('every entry lands under the caller tenant and never under the other', async () => {
    const a = await userFor(A);
    const b = await userFor(B);

    const ra = (await suggest(a, A)).json<Body>();
    const rb = (await suggest(b, B)).json<Body>();

    expect((await waitForHistory(A, ra.requestId)).userId).toBe(a.uid);
    expect((await waitForHistory(B, rb.requestId)).userId).toBe(b.uid);
    expect(await history.read(B.id, ra.requestId)).toBeUndefined();
    expect(await history.read(A.id, rb.requestId)).toBeUndefined();
  });

  it('a tenant history holds its own users and none of the other, whatever the source', async () => {
    const a = await userFor(A);
    const b = await userFor(B);
    const label = `shared-${randomUUID().slice(0, 8)}`;

    // llm for A, llm for B on the identical body, then a fallback for each.
    const served = [
      { t: A, body: (await suggest(a, A, { label })).json<Body>() },
      { t: B, body: (await suggest(b, B, { label })).json<Body>() },
    ];
    generator.failing = true;
    served.push({ t: A, body: (await suggest(a, A, { occasion: 'birthday' })).json<Body>() });
    served.push({ t: B, body: (await suggest(b, B, { occasion: 'birthday' })).json<Body>() });
    await Promise.all(served.map((s) => waitForHistory(s.t, s.body.requestId)));

    const inA = await history.userIds(A.id);
    const inB = await history.userIds(B.id);
    expect(inA).toContain(a.uid);
    expect(inB).toContain(b.uid);
    expect(inA.filter((u) => B.uids.includes(u))).toEqual([]);
    expect(inB.filter((u) => A.uids.includes(u))).toEqual([]);
  });
});

describe('tenant isolation: suggestion cache', () => {
  // The two configs must be IDENTICAL here: configVersion is part of the cache key, so with
  // different brand voices the keys would differ even if the tenant id were dropped from them,
  // and this test could not catch that mistake. Both are this suite's own tenants, so rewriting
  // B's config affects nobody else; it is restored afterwards for the later describe blocks.
  beforeAll(async () => {
    await seeds.upsert(seedFor(B, VOICE_A, 'warm', templatesB()));
  });
  afterAll(async () => {
    await seeds.upsert(seedB());
  });

  it('identical requests from two tenants never share an entry', async () => {
    const a = await userFor(A);
    const b = await userFor(B);
    const label = `same-${randomUUID().slice(0, 8)}`;

    const ra = (await suggest(a, A, { label })).json<Body>();
    const rb = (await suggest(b, B, { label })).json<Body>();

    // Same body, same config, same prompt version: only the tenant tells the two apart.
    expect(generator.callsFor(A.id)[0]?.tenant.configVersion).toBe(
      generator.callsFor(B.id)[0]?.tenant.configVersion,
    );
    expect(ra.source).toBe('llm');
    expect(rb.source).toBe('llm');
    expect(generator.callsFor(A.id)).toHaveLength(1);
    expect(generator.callsFor(B.id)).toHaveLength(1);
    expect(texts(ra)).toContain(llmMarker(A));
    expect(texts(rb)).toContain(llmMarker(B));
    expect(texts(rb)).not.toContain(llmMarker(A));

    const keys = await admin.keys('sugg:*');
    expect(keys).toHaveLength(2);
    expect(keys.filter((k) => k.startsWith(`sugg:${A.id}:`))).toHaveLength(1);
    expect(keys.filter((k) => k.startsWith(`sugg:${B.id}:`))).toHaveLength(1);
    const hash = (key: string) => key.split(':').pop();
    expect(hash(keys[0] ?? '')).not.toBe(hash(keys[1] ?? ''));
  });

  it('each tenant is then served from its own entry on the repeat', async () => {
    const a = await userFor(A);
    const b = await userFor(B);
    const label = `repeat-${randomUUID().slice(0, 8)}`;
    await suggest(a, A, { label });
    await suggest(b, B, { label });

    const ra = (await suggest(a, A, { label })).json<Body>();
    const rb = (await suggest(b, B, { label })).json<Body>();

    expect([ra.source, rb.source]).toEqual(['cache', 'cache']);
    expect(texts(ra)).toContain(llmMarker(A));
    expect(texts(rb)).toContain(llmMarker(B));
    expect(generator.calls).toHaveLength(2);
  });
});

describe('tenant isolation: monthly quota', () => {
  it('exhausting the quota of A gives A 429 QUOTA_EXCEEDED while B still gets 200', async () => {
    const a = await userFor(A);
    const b = await userFor(B);

    // Both tenants have the same quota (3 real model calls); each label is a distinct request.
    // With a shared counter, B would already be over; with B reading A's limit, the same.
    for (let i = 0; i < QUOTA; i += 1) {
      expect((await suggest(a, A)).statusCode).toBe(200);
    }
    const over = await suggest(a, A);
    const other = await suggest(b, B);

    expect(over.statusCode).toBe(429);
    expect(over.json<Body>().error?.code).toBe('QUOTA_EXCEEDED');
    expect(other.statusCode).toBe(200);
    expect(other.json<Body>().tenant).toBe(B.id);
    expect(generator.callsFor(A.id)).toHaveLength(QUOTA);
    expect(generator.callsFor(B.id)).toHaveLength(1);
  });

  it('counts each tenant in its own Redis counter', async () => {
    const a = await userFor(A);
    const b = await userFor(B);

    await suggest(a, A);
    await suggest(a, A);
    await suggest(b, B);

    const counters = await admin.keys('quota:*');
    const value = async (tenant: Tenant) => {
      const key = counters.find((k) => k.startsWith(`quota:${tenant.id}:`));
      return key === undefined ? undefined : Number(await admin.get(key));
    };
    expect(await value(A)).toBe(2);
    expect(await value(B)).toBe(1);
  });
});

// The limiters use the default 60 s fixed windows (10 per user, 60 per tenant). Nothing here
// waits on the clock: every user is created BEFORE the first request, the window opens at the
// first hit, and the whole burst is at most 61 in-process calls, a few seconds against 60.
describe('tenant isolation: rate limits', () => {
  // Cache hits are free for the quota but still count for the limiters, so one body repeated is
  // the cheapest way to spend a rate budget.
  it('a user over the per-user limit does not limit a user of the other tenant', async () => {
    const a = await userFor(A);
    const b = await userFor(B);
    const label = `rl-${randomUUID().slice(0, 8)}`;

    for (let i = 0; i < 10; i += 1) {
      expect((await suggest(a, A, { label })).statusCode).toBe(200);
    }
    const blocked = await suggest(a, A, { label });
    const other = await suggest(b, B, { label });

    expect(blocked.statusCode).toBe(429);
    expect(blocked.json<Body>().error?.code).toBe('RATE_LIMITED');
    expect(other.statusCode).toBe(200);
    // The user counter is keyed by tenant AND user id.
    const keys = await admin.keys('rl:*');
    expect(keys.some((k) => k.includes(`user:${A.id}:${a.uid}`))).toBe(true);
    expect(keys.some((k) => k.includes(`user:${B.id}:${b.uid}`))).toBe(true);
  });

  it('a saturated tenant budget of A does not limit B', async () => {
    const label = `rt-${randomUUID().slice(0, 8)}`;
    // 6 users x 10 requests = the 60 per-minute tenant limit, with no user over its own limit.
    const sessions = await Promise.all(Array.from({ length: 6 }, () => userFor(A)));
    const seventh = await userFor(A);
    const b = await userFor(B);

    for (const session of sessions) {
      for (let i = 0; i < 10; i += 1) {
        expect((await suggest(session, A, { label })).statusCode).toBe(200);
      }
    }
    const blocked = await suggest(seventh, A, { label });
    const other = await suggest(b, B, { label });

    expect(blocked.statusCode).toBe(429);
    expect(blocked.json<Body>().error?.code).toBe('RATE_LIMITED');
    expect(other.statusCode).toBe(200);
  }, 90_000);
});
