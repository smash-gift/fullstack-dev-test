import type { FastifyInstance, InjectOptions } from 'fastify';
import { afterEach, describe, expect, it } from 'vitest';
import { buildApp } from './app.js';
import type { AppContainer } from './app.js';
import {
  AuthenticateRequest,
  AuthUnavailableError,
  CreateSession,
} from './modules/identity/index.js';
import type { TokenVerifier, VerifiedIdentity } from './modules/identity/index.js';
import { ReadinessState } from './modules/health/index.js';
import { TenantId, err, ok, systemClock } from './modules/shared/kernel/index.js';
import type { Result } from './modules/shared/kernel/index.js';
import { loadConfig } from './modules/shared/platform/config.js';
import { GetTenant } from './modules/tenancy/index.js';
import type { TenantRepository } from './modules/tenancy/index.js';
import { InMemoryTenantRepository } from './modules/tenancy/adapters/out/testing/in-memory-tenant-repository.js';
import { aTenant } from './modules/tenancy/domain/testing/index.js';

// Plan section 12: "an error never contains a stack or the provider's message". Every public
// failure status goes through the real app (buildApp: real rate limit, real auth hook, real
// routes, real AuthenticateRequest/CreateSession/GetTenant). Each dependency is a fake that throws
// an error carrying sentinel text; the client must never see any of it, nor an echo of its own
// input, nor a stack frame or file path.
const STACK = 'SENTINEL-STACK';
const PROVIDER = 'SENTINEL-PROVIDER';
const FIRESTORE = 'SENTINEL-FIRESTORE';
const REDIS = 'SENTINEL-REDIS';
const INPUT = 'SENTINEL-INPUT';
const SENTINELS = [STACK, PROVIDER, FIRESTORE, REDIS, INPUT];

const config = loadConfig({
  FIRESTORE_EMULATOR_HOST: '127.0.0.1:8080',
  FIREBASE_AUTH_EMULATOR_HOST: '127.0.0.1:9099',
  NODE_ENV: 'test',
  LOG_LEVEL: 'silent',
});

const identity = (tenantClaim: unknown = 'acme'): VerifiedIdentity => ({
  uid: 'user-1',
  tenantClaim,
  authTime: new Date(),
});

type VerifierMode = 'ok' | 'unavailable' | 'bug' | 'sdk-error';

class ScriptedVerifier implements TokenVerifier {
  mode: VerifierMode = 'ok';
  claim: unknown = 'acme';

  // eslint-disable-next-line @typescript-eslint/require-await -- mirrors the async port
  async verifySessionCookie(cookie: string): Promise<Result<VerifiedIdentity, never>> {
    return this.answer(cookie) as Result<VerifiedIdentity, never>;
  }

  // eslint-disable-next-line @typescript-eslint/require-await -- mirrors the async port
  async verifyIdToken(idToken: string): Promise<Result<VerifiedIdentity, never>> {
    return this.answer(idToken) as Result<VerifiedIdentity, never>;
  }

  private answer(token: string): Result<VerifiedIdentity, { code: 'token-invalid' }> {
    if (this.mode === 'unavailable') {
      // The cause keeps only name/code by design; the message is dropped by AuthUnavailableError.
      throw new AuthUnavailableError({ name: 'FirebaseAuthError', code: PROVIDER });
    }
    if (this.mode === 'bug') throw new TypeError(`${STACK} Cannot read properties of undefined`);
    if (this.mode === 'sdk-error') {
      throw Object.assign(new Error(`${PROVIDER} auth/internal-error`), {
        statusCode: 400,
      });
    }
    return token === 'good' ? ok(identity(this.claim)) : err({ code: 'token-invalid' });
  }
}

class ThrowingTenantRepository implements TenantRepository {
  constructor(private readonly failure: Error) {}
  // eslint-disable-next-line @typescript-eslint/require-await -- mirrors the async port
  async findById(): Promise<never> {
    throw this.failure;
  }
  // eslint-disable-next-line @typescript-eslint/require-await -- mirrors the async port
  async save(): Promise<void> {
    throw this.failure;
  }
}

type SuggestResult = Awaited<ReturnType<AppContainer['suggestMessages']['execute']>>;

interface Rig {
  readonly verifier: ScriptedVerifier;
  readonly tenants: InMemoryTenantRepository;
  suggest: () => Promise<SuggestResult>;
}

const apps: FastifyInstance[] = [];

async function rig(
  options: { tenantRepo?: TenantRepository; readiness?: ReadinessState; redisProbe?: boolean } = {},
) {
  const verifier = new ScriptedVerifier();
  const tenants = new InMemoryTenantRepository();
  await tenants.save(aTenant());
  const state: Rig = {
    verifier,
    tenants,
    suggest: () => Promise.reject(new Error('suggest not scripted')),
  };
  const authenticate = new AuthenticateRequest(
    verifier,
    new GetTenant(options.tenantRepo ?? tenants),
  );
  const container: AppContainer = {
    authenticate,
    createSession: new CreateSession(
      verifier,
      {
        createSessionCookie: () => Promise.reject(new Error(`${PROVIDER} issuer`)),
        revokeSessions: () => Promise.reject(new Error(`${PROVIDER} revoke`)),
      },
      systemClock,
    ),
    endSession: { execute: () => Promise.reject(new Error(`${PROVIDER} logout`)) },
    suggestMessages: { execute: () => state.suggest() },
    ...(options.redisProbe === true && {
      probes: { redis: () => Promise.reject(new Error(`${REDIS} ECONNREFUSED`)) },
    }),
  };
  const app = await buildApp({
    config,
    container: () => container,
    ...(options.readiness !== undefined && { readiness: options.readiness }),
  });
  apps.push(app);
  return { app, state };
}

const VALID = {
  occasion: { kind: 'birthday' },
  relationship: { kind: 'friend' },
  locale: 'en',
};
const AUTH = { authorization: 'Bearer good', 'x-forwarded-host': 'acme.localhost' };
const post = (payload: unknown, headers: Record<string, string> = AUTH): InjectOptions => ({
  method: 'POST',
  url: '/v1/suggestions',
  headers,
  payload: payload as InjectOptions['payload'],
});

// A whole response, headers included, must be free of anything internal.
function expectClean(
  response: { statusCode: number; body: string; headers: object },
  status: number,
) {
  expect(response.statusCode).toBe(status);
  const everything = `${response.body}\n${JSON.stringify(response.headers)}`;
  for (const sentinel of SENTINELS) expect(everything).not.toContain(sentinel);
  expect(everything).not.toMatch(
    /\n\s+at \S|\w+\.(?:ts|js|mjs|cjs):\d+|node_modules|node:internal/,
  );
  expect(everything).not.toMatch(/[A-Za-z]:\\|\/(?:app|usr|home|src|backend)\//);
  expect(everything).not.toMatch(/\b(?:stack|ECONNREFUSED|ioredis|gemini|genai)\b/i);
}

function expectEnvelope(response: { body: string }, code: string) {
  const body = JSON.parse(response.body) as {
    requestId: unknown;
    error: { code: string; message: string };
  };
  expect(Object.keys(body).sort()).toEqual(['error', 'requestId']);
  expect(Object.keys(body.error).sort()).toEqual(['code', 'message']);
  expect(body.error.code).toBe(code);
}

afterEach(async () => {
  await Promise.all(apps.splice(0).map((app) => app.close()));
});

describe('error responses never leak internals', () => {
  describe('400', () => {
    it.each([
      [
        'an invalid free-text label',
        post({ ...VALID, occasion: { kind: 'other', label: `${INPUT}\u0000` } }),
      ],
      ['an unknown locale', post({ ...VALID, locale: INPUT })],
      ['an unknown occasion kind', post({ ...VALID, occasion: { kind: INPUT } })],
      ['a wrong-typed field', post({ ...VALID, regenerate: INPUT })],
      [
        'malformed JSON',
        {
          method: 'POST',
          url: '/v1/suggestions',
          headers: { ...AUTH, 'content-type': 'application/json' },
          payload: `{"locale":"${INPUT}"`,
        } satisfies InjectOptions,
      ],
      [
        'an empty JSON body',
        {
          method: 'POST',
          url: '/v1/suggestions',
          headers: { ...AUTH, 'content-type': 'application/json' },
          payload: '',
        } satisfies InjectOptions,
      ],
    ])('suggestions: %s', async (_name, request) => {
      const { app } = await rig();
      const response = await app.inject(request);
      expectClean(response, 400);
      expectEnvelope(response, 'VALIDATION_ERROR');
    });

    it('session: a body with unknown keys and a sentinel value', async () => {
      const { app } = await rig();
      const response = await app.inject({
        method: 'POST',
        url: '/v1/auth/session',
        headers: { 'x-forwarded-host': 'acme.localhost' },
        payload: { idToken: 'x', [INPUT]: INPUT },
      });
      expectClean(response, 400);
      expectEnvelope(response, 'VALIDATION_ERROR');
    });
  });

  describe('401', () => {
    it.each([
      ['no credentials', {}],
      ['an unknown cookie echoing input', { authorization: `Bearer ${INPUT}` }],
      ['a malformed authorization header', { authorization: INPUT }],
    ])('protected route with %s', async (_name, headers) => {
      const { app } = await rig();
      const response = await app.inject(post(VALID, headers));
      expectClean(response, 401);
      expectEnvelope(response, 'UNAUTHORIZED');
    });

    it('unknown path without a session (401 before 404)', async () => {
      const { app } = await rig();
      const response = await app.inject({ url: `/v1/${INPUT}?q=${INPUT}` });
      expectClean(response, 401);
    });

    it('session creation with a rejected token', async () => {
      const { app } = await rig();
      const response = await app.inject({
        method: 'POST',
        url: '/v1/auth/session',
        headers: { 'x-forwarded-host': 'acme.localhost' },
        payload: { idToken: INPUT },
      });
      expectClean(response, 401);
      expectEnvelope(response, 'UNAUTHORIZED');
    });
  });

  describe('403', () => {
    it('session creation on another workspace subdomain', async () => {
      const { app } = await rig();
      const response = await app.inject({
        method: 'POST',
        url: '/v1/auth/session',
        headers: { 'x-forwarded-host': `${INPUT}.localhost` },
        payload: { idToken: 'good' },
      });
      expectClean(response, 403);
      expectEnvelope(response, 'FORBIDDEN');
    });

    it('inactive tenant', async () => {
      const { app, state } = await rig();
      await state.tenants.save(aTenant({ status: 'inactive' }));
      const response = await app.inject(post(VALID));
      expectClean(response, 403);
      expectEnvelope(response, 'TENANT_INACTIVE');
    });

    it('subdomain that disagrees with the claim (host is not echoed)', async () => {
      const { app } = await rig();
      const response = await app.inject(
        post(VALID, { ...AUTH, 'x-forwarded-host': `${INPUT}.localhost` }),
      );
      expectClean(response, 403);
      expectEnvelope(response, 'FORBIDDEN');
    });

    it('claim that is not a valid tenant id (claim is not echoed)', async () => {
      const { app, state } = await rig();
      state.verifier.claim = `${INPUT}/../x`;
      const response = await app.inject(post(VALID));
      expectClean(response, 403);
      expectEnvelope(response, 'FORBIDDEN');
    });

    it('claim for a tenant that has no record', async () => {
      const { app, state } = await rig();
      state.verifier.claim = 'ghost';
      const response = await app.inject(
        post(VALID, { ...AUTH, 'x-forwarded-host': 'ghost.localhost' }),
      );
      expectClean(response, 403);
      expectEnvelope(response, 'FORBIDDEN');
    });

    it('a stored tenant record that is corrupt', async () => {
      const { app, state } = await rig();
      state.tenants.putRaw('acme', { status: INPUT });
      const response = await app.inject(post(VALID));
      expectClean(response, 403);
      expectEnvelope(response, 'FORBIDDEN');
    });
  });

  describe('404', () => {
    it('unknown route does not echo path or query', async () => {
      const { app } = await rig();
      const response = await app.inject({ url: `/v1/${INPUT}?q=${INPUT}`, headers: AUTH });
      expectClean(response, 404);
      expectEnvelope(response, 'NOT_FOUND');
    });

    it('wrong method on a known path', async () => {
      const { app } = await rig();
      const response = await app.inject({
        method: 'DELETE',
        url: `/v1/suggestions?x=${INPUT}`,
        headers: AUTH,
      });
      expectClean(response, 404);
    });
  });

  describe('413 and 415', () => {
    it('oversized body is not echoed', async () => {
      const { app } = await rig();
      const response = await app.inject({
        method: 'POST',
        url: '/v1/suggestions',
        headers: { ...AUTH, 'content-type': 'application/json' },
        payload: JSON.stringify({ blob: `${INPUT}${'x'.repeat(17 * 1024)}` }),
      });
      expectClean(response, 413);
      expectEnvelope(response, 'PAYLOAD_TOO_LARGE');
    });

    it('unsupported media type does not echo the content type', async () => {
      const { app } = await rig();
      const response = await app.inject({
        method: 'POST',
        url: '/v1/suggestions',
        headers: { ...AUTH, 'content-type': `text/${INPUT.toLowerCase()}` },
        payload: INPUT,
      });
      expectClean(response, 415);
      expectEnvelope(response, 'UNSUPPORTED_MEDIA_TYPE');
    });
  });

  describe('429', () => {
    it('per-IP rate limit', async () => {
      const { app } = await rig();
      // Unauthenticated POSTs: the IP limit runs before auth, so 401 turns into 429 at the cap.
      let last = await app.inject(post(VALID, {}));
      for (let i = 0; i < 125 && last.statusCode !== 429; i += 1) {
        last = await app.inject(post(VALID, {}));
      }
      expectClean(last, 429);
      expectEnvelope(last, 'RATE_LIMITED');
    });

    it('per-user rate limit', async () => {
      const { app, state } = await rig();
      state.suggest = () => Promise.reject(new Error(PROVIDER));
      let last = await app.inject(post(VALID));
      for (let i = 0; i < 12 && last.statusCode !== 429; i += 1)
        last = await app.inject(post(VALID));
      expectClean(last, 429);
      expectEnvelope(last, 'RATE_LIMITED');
    });

    it('monthly quota exhausted', async () => {
      const { app, state } = await rig();
      state.suggest = () =>
        Promise.resolve(err({ code: 'QUOTA_EXCEEDED' as const, retryAfterSeconds: 90 }));
      const response = await app.inject(post(VALID));
      expectClean(response, 429);
      expectEnvelope(response, 'QUOTA_EXCEEDED');
    });
  });

  describe('500', () => {
    const failures: [string, () => unknown][] = [
      ['an Error with a stack and provider text', () => new Error(`${PROVIDER} ${STACK}`)],
      [
        'an SDK error that carries its own statusCode and message',
        () =>
          Object.assign(new Error(`${PROVIDER} quota`), {
            statusCode: 429,
            status: 'RESOURCE_EXHAUSTED',
          }),
      ],
      [
        'a Firestore error',
        () =>
          Object.assign(new Error(`14 UNAVAILABLE: ${FIRESTORE}`), {
            code: 14,
            details: FIRESTORE,
          }),
      ],
      [
        'a Redis error',
        () => Object.assign(new Error(`${REDIS} ECONNREFUSED`), { code: 'ECONNREFUSED' }),
      ],
      ['a thrown string', () => `${STACK} thrown as a string`],
      ['a thrown object', () => ({ message: PROVIDER, stack: STACK })],
    ];
    it.each(failures)('use case rejects with %s', async (_name, make) => {
      const { app, state } = await rig();
      // eslint-disable-next-line @typescript-eslint/prefer-promise-reject-errors -- thrown non-Errors are the point
      state.suggest = () => Promise.reject(make());
      const response = await app.inject(post(VALID));
      expectClean(response, 500);
      expectEnvelope(response, 'INTERNAL_ERROR');
    });

    it('a programming error inside the token verifier', async () => {
      const { app, state } = await rig();
      state.verifier.mode = 'bug';
      const response = await app.inject(post(VALID));
      expectClean(response, 500);
      expectEnvelope(response, 'INTERNAL_ERROR');
    });

    it('an SDK error that carries a 4xx statusCode is not trusted', async () => {
      const { app, state } = await rig();
      state.verifier.mode = 'sdk-error';
      const response = await app.inject(post(VALID));
      expectClean(response, 500);
    });

    it('a programming error inside the tenant store', async () => {
      const { app } = await rig({
        tenantRepo: new ThrowingTenantRepository(
          new TypeError(`${FIRESTORE} undefined is not a function`),
        ),
      });
      const response = await app.inject(post(VALID));
      expectClean(response, 500);
      expectEnvelope(response, 'INTERNAL_ERROR');
    });

    it('session creation when the cookie issuer throws', async () => {
      const { app } = await rig();
      const response = await app.inject({
        method: 'POST',
        url: '/v1/auth/session',
        headers: { 'x-forwarded-host': 'acme.localhost' },
        payload: { idToken: 'good' },
      });
      expectClean(response, 500);
      expectEnvelope(response, 'INTERNAL_ERROR');
    });

    it('logout when the session store throws', async () => {
      const { app } = await rig();
      const response = await app.inject({ method: 'POST', url: '/v1/auth/logout', headers: AUTH });
      expectClean(response, 500);
    });
  });

  describe('503', () => {
    it('auth provider outage (verifier)', async () => {
      const { app, state } = await rig();
      state.verifier.mode = 'unavailable';
      const response = await app.inject(post(VALID));
      expectClean(response, 503);
      expectEnvelope(response, 'AUTH_UNAVAILABLE');
    });

    it('tenant store outage (Firestore error text)', async () => {
      const { app } = await rig({
        tenantRepo: new ThrowingTenantRepository(
          Object.assign(new Error(`14 UNAVAILABLE: ${FIRESTORE}`), { code: 14 }),
        ),
      });
      const response = await app.inject(post(VALID));
      expectClean(response, 503);
      expectEnvelope(response, 'AUTH_UNAVAILABLE');
    });

    it('session creation during an auth outage', async () => {
      const { app, state } = await rig();
      state.verifier.mode = 'unavailable';
      const response = await app.inject({
        method: 'POST',
        url: '/v1/auth/session',
        headers: { 'x-forwarded-host': 'acme.localhost' },
        payload: { idToken: INPUT },
      });
      expectClean(response, 503);
      expectEnvelope(response, 'AUTH_UNAVAILABLE');
    });

    it('readiness while shutting down, with a failing Redis probe', async () => {
      const readiness = new ReadinessState();
      const { app } = await rig({ readiness, redisProbe: true });
      readiness.beginShutdown();
      const response = await app.inject({ url: '/health/ready' });
      expectClean(response, 503);
    });

    it('readiness reports a failing dependency by status word only', async () => {
      const { app } = await rig({ redisProbe: true });
      const response = await app.inject({ url: '/health/ready' });
      expectClean(response, 200);
    });
  });

  it('keeps TenantId parsing from echoing its input', () => {
    const result = TenantId.create(`${INPUT}/x`);
    expect(JSON.stringify(result)).not.toContain(INPUT);
  });
});
