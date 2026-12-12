import Fastify, { LogController, type FastifyBaseLogger, type FastifyInstance } from 'fastify';
import helmet from '@fastify/helmet';
import type { Redis } from 'ioredis';
import { DependencyStatusReporter, ReadinessState } from './modules/health/index.js';
import type { DependencyProbes } from './modules/health/index.js';
import { healthRoutes } from './modules/health/adapters/in/http/health-routes.js';
import {
  envelopeErrorHandler,
  envelopeNotFoundHandler,
} from './modules/shared/platform/http-error.js';
import { authPlugin } from './modules/identity/adapters/in/http/auth-plugin.js';
import { identityRoutes } from './modules/identity/adapters/in/http/identity-routes.js';
import { suggestionsRoutes } from './modules/suggestions/adapters/in/http/suggestions-routes.js';
import type { AuthenticateRequest, CreateSession, EndSession } from './modules/identity/index.js';
import type { SuggestMessages } from './modules/suggestions/index.js';
import type { AppConfig } from './modules/shared/platform/config.js';
import { rateLimitPlugin } from './modules/shared/platform/http/rate-limit-plugin.js';
import {
  REQUEST_ID_HEADER,
  buildLoggerOptions,
  generateRequestId,
} from './modules/shared/platform/logger.js';

/** What the HTTP layer needs from the composition root (see composition/container.ts). */
export interface AppContainer {
  readonly authenticate: Pick<AuthenticateRequest, 'execute'>;
  readonly createSession: Pick<CreateSession, 'execute'>;
  readonly endSession: Pick<EndSession, 'execute'>;
  readonly suggestMessages: Pick<SuggestMessages, 'execute'>;
  /** Shared counters for the rate limit; absent = per-process counters (unit tests). */
  readonly redis?: Redis;
  readonly probes?: DependencyProbes;
  readonly closables?: readonly (() => Promise<unknown>)[];
}

export interface AppBaseDeps {
  config: AppConfig;
  /** Test seam: capture log lines instead of writing to stdout. */
  logStream?: { write(line: string): void };
  /** One per process; shared with the shutdown sequence in main.ts. */
  readiness?: ReadinessState;
  /**
   * Cheap liveness probes for the readiness body. Missing = reported "unknown". Firestore has no
   * probe wired on purpose: every check is a billed read that can hang on gRPC reconnects, and the
   * history write already fails open; Redis PING is free and bounded by the command timeout.
   */
  probes?: DependencyProbes;
  /** Resources to release on app.close() (Redis, Firebase); run in parallel, errors tolerated. */
  closables?: readonly (() => Promise<unknown>)[];
}

/**
 * Either a container (the real API: rate limit, auth and routes are registered) or an explicit
 * `healthOnly: true` (platform tests). There is no implicit third option, so a forgotten container
 * is a compile error rather than an app that quietly serves nothing, or later serves unprotected
 * routes.
 */
export type AppDeps = AppBaseDeps &
  (
    | {
        /**
         * Builds the object graph. A factory (not a value) because the adapters need the app's
         * logger, which only exists once Fastify is created.
         */
        container: (log: FastifyBaseLogger) => AppContainer;
        healthOnly?: never;
      }
    | { healthOnly: true; container?: never }
  );

// Composition root. Builds the app without listening so tests drive it through inject().
export async function buildApp({
  config,
  logStream,
  readiness = new ReadinessState(),
  probes = {},
  closables = [],
  container,
}: AppDeps): Promise<FastifyInstance> {
  const app = Fastify({
    logger: logStream
      ? { ...buildLoggerOptions(config), stream: logStream }
      : buildLoggerOptions(config),
    // Disabled because our genReqId already reads x-request-id, with validation: Fastify's own
    // header handling would trust the raw client value.
    requestIdHeader: false,
    // Fastify 5.x deprecated the top-level requestIdLogLabel in favour of logController.
    logController: new LogController({ requestIdLogLabel: 'requestId' }),
    genReqId: (req) => generateRequestId(req.headers[REQUEST_ID_HEADER]),
    // Suggestion requests are tiny; a small cap bounds memory per request.
    bodyLimit: 16 * 1024,
    // The API sits behind Traefik and the BFF, which forward the client address in X-Forwarded-For.
    // Without this every request would share the proxy's IP and the per-IP rate limit would
    // throttle all users together. Bounded (TRUST_PROXY, default loopback + private ranges): the
    // header is honoured only from the internal network, so an outside peer cannot spoof its IP.
    // A number (hop count) is supported at runtime by proxy-addr but missing from Fastify's typings.
    trustProxy: config.TRUST_PROXY as string,
  });

  // JSON API, no HTML: CSP denies everything and framing, so a stray HTML/error body can never
  // load or run anything. No CORS plugin on purpose: the browser only talks to the Next.js
  // server, which calls this API server-to-server, so no cross-origin header is ever sent.
  // hsts off: internal HTTP API behind Traefik/the BFF; TLS terminates at the edge, which owns HSTS.
  await app.register(helmet, {
    hsts: false,
    contentSecurityPolicy: {
      directives: { defaultSrc: ["'none'"], frameAncestors: ["'none'"] },
    },
  });

  const wired = container?.(app.log);
  const allClosables = [...closables, ...(wired?.closables ?? [])];
  const allProbes = { ...probes, ...wired?.probes };

  try {
    app.addHook('onClose', async () => {
      await Promise.allSettled(allClosables.map((close) => close()));
    });

    app.addHook('onSend', async (request, reply) => {
      reply.header(REQUEST_ID_HEADER, request.id);
    });

    // Root handlers: the defaults echo the query string (404) and error.message (5xx) to the client.
    app.setErrorHandler(envelopeErrorHandler);
    app.setNotFoundHandler(envelopeNotFoundHandler);

    await app.register(healthRoutes, {
      replicaId: config.REPLICA_ID,
      readiness,
      dependencies: new DependencyStatusReporter({ probes: allProbes }),
    });

    if (wired !== undefined) {
      // ORDER MATTERS (both plugins skip encapsulation, so their hooks cover only what is registered
      // AFTER them): rate limit first so a flood is rejected before it costs a Firebase verification,
      // then auth, then every route module. A route registered before authPlugin would be public.
      await app.register(rateLimitPlugin, wired.redis === undefined ? {} : { redis: wired.redis });
      await app.register(authPlugin, { authenticate: wired.authenticate });
      await app.register(identityRoutes, {
        createSession: wired.createSession,
        endSession: wired.endSession,
      });
      await app.register(suggestionsRoutes, { suggestMessages: wired.suggestMessages });
    }
  } catch (error) {
    // The container already opened Redis/Firebase: a failed boot must not leave them (and the
    // reconnect loop) holding the process. close() runs the onClose hook, which owns the closables
    // (registered first thing in this block, before anything that can fail).
    await app.close().catch(() => undefined);
    throw error;
  }
  return app;
}
