import rateLimit, { normalizeIP } from '@fastify/rate-limit';
import type { FastifyPluginAsync, FastifyReply, FastifyRequest } from 'fastify';
import type { Redis } from 'ioredis';
import { HttpError } from '../http-error.js';
import '../tenant-context.js';
import { ResilientRateLimitStore } from './resilient-rate-limit-store.js';

export interface RateLimitPluginOptions {
  // Shared counters: with the same Redis, N API replicas enforce ONE limit. Without it (unit
  // tests, local runs) the counters live in this process only.
  readonly redis?: Redis;
  readonly windowMs?: number;
  // Per client IP, every route except /health/*. Runs in onRequest, before auth: a flood is
  // rejected before it costs a Firebase verification.
  readonly ipMax?: number;
  // Per client IP on /v1/auth/*: each call reaches Firebase Auth, and these routes are public.
  readonly authIpMax?: number;
  // Per verified tenant / per verified user, in preHandler (after auth). They protect the costly
  // generation endpoint, so they count only the routes in `generationRoutes`.
  readonly tenantMax?: number;
  readonly userMax?: number;
  // Route PATTERNS (routeOptions.url) the tenant/user limits apply to. Every other route only
  // gets the per-IP limits.
  readonly generationRoutes?: readonly string[];
  // See ResilientRateLimitStore.
  readonly fallbackDivisor?: number;
  // Called on EVERY Redis failure of the store (the log line is throttled, this is not). Lets a
  // test or a metric see that the shared counter was bypassed.
  readonly onRedisError?: (error: unknown) => void;
}

const DEFAULTS = {
  windowMs: 60_000,
  ipMax: 120,
  authIpMax: 20,
  tenantMax: 60,
  userMax: 10,
} as const;

// Probes hit these every few seconds from one IP; a 429 would take the replica out of rotation.
const EXEMPT_ROUTES: ReadonlySet<string> = new Set(['/health/live', '/health/ready']);
const DEFAULT_GENERATION_ROUTES: readonly string[] = ['/v1/suggestions'];
const AUTH_PREFIX = '/v1/auth/';
const ERROR_LOG_INTERVAL_MS = 10_000;

const tenantOf = (request: FastifyRequest): string => request.tenantContext?.tenant.id.value ?? '';

const routePattern = (request: FastifyRequest): string | undefined => request.routeOptions.url;
const isExempt = (request: FastifyRequest): boolean => {
  const pattern = routePattern(request);
  return pattern !== undefined && EXEMPT_ROUTES.has(pattern);
};
const isAuthRoute = (request: FastifyRequest): boolean =>
  routePattern(request)?.startsWith(AUTH_PREFIX) === true;

// No Redis configured: every command "fails", so the store runs purely on its local counters.
const failingRedis = {
  eval: () => Promise.reject(new Error('no redis configured')),
} as unknown as Redis;

/**
 * Rate limiting for the API (`@fastify/rate-limit` + a Redis-backed store).
 *
 * REGISTRATION ORDER: register this plugin BEFORE the auth plugin. Fastify runs onRequest hooks
 * in registration order, so registered after auth, an unauthenticated flood would never be
 * IP-limited and every request would cost a Firebase verification (tested in
 * auth-rate-limit-order.test.ts). The tenant/user limits still run after auth because they live
 * in `preHandler`, which follows every onRequest hook.
 *
 * Client IP: keys on `request.ip`, which is the socket address unless the peer is trusted by
 * Fastify `trustProxy`. The app sets it from TRUST_PROXY (default: loopback + private ranges, i.e.
 * the internal network where Traefik and the BFF live). A request from a trusted peer is keyed on
 * the client IP in X-Forwarded-For (the BFF must overwrite that header with the browser's IP, not
 * append to it); a request from any other address keeps its socket IP, so spoofing the header
 * cannot dodge the limit. Never `trustProxy: true`: that would trust every sender.
 *
 * Tenant/user limits read the VERIFIED `request.tenantContext`, never body, query or headers, and
 * apply to `generationRoutes` only. Public routes have no tenant context: only IP limits there.
 * The user counter is incremented before the tenant check: a user's rejected-by-tenant request
 * still spends their own budget (accepted; the other order would let one tenant's saturation be
 * charged to no one). A user already over their limit never reaches the tenant counter.
 *
 * Windows are fixed, so a client can burst up to 2x the limit across a window boundary
 * (accepted: the limits are abuse protection, the monthly quota is the cost control).
 *
 * Redis down: the store falls back to a conservative per-process counter and logs the error
 * (throttled); `skipOnError` stays on as a last resort so a limiter bug never turns into a 500.
 * Like the auth plugin it skips encapsulation so its hooks apply to routes registered after it.
 */
export const rateLimitPlugin: FastifyPluginAsync<RateLimitPluginOptions> = async (app, options) => {
  const windowMs = options.windowMs ?? DEFAULTS.windowMs;
  const limits = {
    ip: options.ipMax ?? DEFAULTS.ipMax,
    authIp: options.authIpMax ?? DEFAULTS.authIpMax,
    tenant: options.tenantMax ?? DEFAULTS.tenantMax,
    user: options.userMax ?? DEFAULTS.userMax,
  };
  const generationRoutes = new Set(options.generationRoutes ?? DEFAULT_GENERATION_ROUTES);
  const isGeneration = (request: FastifyRequest): boolean => {
    const pattern = routePattern(request);
    return pattern !== undefined && generationRoutes.has(pattern);
  };

  let lastErrorLogAt = 0;
  const store = new ResilientRateLimitStore(options.redis ?? failingRedis, {
    // Without Redis the local counters ARE the limit, not a degraded mode: no reduction.
    fallbackDivisor: options.redis === undefined ? 1 : options.fallbackDivisor,
    onRedisError: (error) => {
      if (options.redis === undefined) return;
      options.onRedisError?.(error);
      const now = Date.now();
      if (now - lastErrorLogAt < ERROR_LOG_INTERVAL_MS) return;
      lastErrorLogAt = now;
      // Name and code only: messages can embed the Redis URL.
      const code = (error as { code?: unknown } | null)?.code;
      app.log.error(
        {
          errName: error instanceof Error ? error.name : typeof error,
          errCode: typeof code === 'string' ? code : undefined,
        },
        'rate limit store unavailable, using local fallback limit',
      );
    },
  });

  await app.register(rateLimit, {
    global: false,
    skipOnError: true,
    // The plugin does `new Store(params)`; a constructor that returns an object makes `new`
    // yield that object, so we hand it the one instance built above. The cast is needed because
    // the plugin's type wants a class implementing its store interface, and a plain function
    // is not one to TypeScript.
    store: function BoundStore() {
      return store;
    } as unknown as new () => ResilientRateLimitStore,
  });

  // createRateLimit (not app.rateLimit): the latter marks the request "already limited" per
  // plugin, so a second limiter on the same request would be skipped.
  const make = (
    max: number,
    keyGenerator: (request: FastifyRequest) => string,
    allowList?: (request: FastifyRequest) => boolean,
  ) =>
    app.createRateLimit({
      max,
      timeWindow: windowMs,
      skipOnError: true,
      keyGenerator,
      ...(allowList !== undefined && { allowList }),
    });

  const clientIp = (request: FastifyRequest): string => normalizeIP(request.ip);
  const ipLimiter = make(limits.ip, (r) => `ip:${clientIp(r)}`, isExempt);
  const authIpLimiter = make(
    limits.authIp,
    (r) => `auth-ip:${clientIp(r)}`,
    (r) => !isAuthRoute(r),
  );
  // Keys come from the verified context only (see the doc above); preHandler guarantees it exists.
  const userLimiter = make(
    limits.user,
    (r) => `user:${tenantOf(r)}:${r.tenantContext?.userId ?? ''}`,
  );
  const tenantLimiter = make(limits.tenant, (r) => `tenant:${tenantOf(r)}`);

  type Limiter = ReturnType<typeof make>;
  const enforce = async (limiter: Limiter, request: FastifyRequest, reply: FastifyReply) => {
    const result = await limiter(request);
    if (result.isAllowed || !result.isExceeded) return;
    // Integer seconds, never 0: a client told "0" would retry immediately.
    reply.header('retry-after', Math.max(1, result.ttlInSeconds));
    throw new HttpError(429, 'RATE_LIMITED', 'Too many requests, retry later');
  };

  app.addHook('onRequest', async (request, reply) => {
    await enforce(ipLimiter, request, reply);
    await enforce(authIpLimiter, request, reply);
  });

  app.addHook('preHandler', async (request, reply) => {
    if (request.tenantContext === undefined || !isGeneration(request)) return;
    // User first: a user already over their limit is rejected without spending tenant budget.
    await enforce(userLimiter, request, reply);
    await enforce(tenantLimiter, request, reply);
  });
};

(rateLimitPlugin as unknown as Record<symbol, boolean>)[Symbol.for('skip-override')] = true;
