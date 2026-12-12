import type { FastifyBaseLogger } from 'fastify';
import type { Redis } from 'ioredis';
import type { DependencyProbes } from '../modules/health/index.js';
import { FirebaseSessionCookieIssuer } from '../modules/identity/adapters/out/firebase/index.js';
import { FirebaseSessionCookieVerifier } from '../modules/identity/adapters/out/firebase/index.js';
import { AuthenticateRequest, CreateSession, EndSession } from '../modules/identity/index.js';
import { randomUuidGenerator, systemClock } from '../modules/shared/kernel/index.js';
import type { AppConfig } from '../modules/shared/platform/config.js';
import {
  closeFirebaseClients,
  getAuthClient,
  getFirestoreClient,
} from '../modules/shared/platform/firebase-admin.js';
import { createRedisClient } from '../modules/shared/platform/redis.js';
import { DefaultFallbackProvider } from '../modules/suggestions/adapters/out/default-fallback/default-fallback-provider.js';
import {
  FirestoreSuggestionHistoryRepository,
  FirestoreTemplateStore,
  TenantFallbackProvider,
} from '../modules/suggestions/adapters/out/firestore/index.js';
import { LogUseCaseEvents } from '../modules/suggestions/adapters/out/observability/index.js';
import {
  RedisGenerationLock,
  RedisSuggestionCache,
  RedisUsageQuota,
} from '../modules/suggestions/adapters/out/redis/index.js';
import { SuggestMessages } from '../modules/suggestions/index.js';
import type { MessageGenerator } from '../modules/suggestions/index.js';
import { FirestoreTenantRepository } from '../modules/tenancy/adapters/out/firestore/index.js';
import { GetTenant } from '../modules/tenancy/index.js';
import { createRedisErrorLogger } from './redis-error-logger.js';
import { createMessageGenerator } from './message-generator-factory.js';
import type { MessageGeneratorDeps } from './message-generator-factory.js';

export interface ContainerOverrides {
  /** Test seam: replaces the LLM adapter (everything else stays real). */
  readonly generator?: MessageGenerator;
  /** Test seam passed to the generator factory (no real SDK client). */
  readonly createModels?: MessageGeneratorDeps['createModels'];
}

export interface Container {
  readonly authenticate: AuthenticateRequest;
  readonly createSession: CreateSession;
  readonly endSession: EndSession;
  readonly suggestMessages: SuggestMessages;
  /** The ONE client shared by cache, quota, lock and rate limit. */
  readonly redis: Redis;
  readonly probes: DependencyProbes;
  readonly closables: readonly (() => Promise<unknown>)[];
}

// pino takes (fields, message); the adapters' ports take (event, fields).
const eventLogger = (log: FastifyBaseLogger) => ({
  info: (event: string, fields: Readonly<Record<string, string>> = {}) => {
    log.info(fields, event);
  },
  warn: (event: string, fields: Readonly<Record<string, string | number>> = {}) => {
    log.warn(fields, event);
  },
  error: (event: string, fields: Readonly<Record<string, string | number>> = {}) => {
    log.error(fields, event);
  },
});

/**
 * Builds every long-lived object of the process exactly once. The use case instance in particular
 * must be a singleton: its single-flight map is per instance, so a second SuggestMessages would
 * silently split the de-duplication. Redis is one client for cache, quota, lock and rate limit:
 * the lock release is ordered after the cache write only on a single connection.
 */
export function createContainer(
  config: AppConfig,
  log: FastifyBaseLogger,
  overrides: ContainerOverrides = {},
): Container {
  // The listener must exist before the first connect attempt (an unhandled 'error' event kills the
  // process); throttled so an outage is visible without flooding the logs.
  const logRedisError = createRedisErrorLogger(log);
  const redis = createRedisClient(config, { onError: logRedisError });

  // quit() flushes pending replies; disconnect() as a fallback when the link is already broken.
  const closeRedis = () =>
    redis.quit().catch(() => {
      redis.disconnect();
    });

  try {
    return wire(config, log, overrides, redis, closeRedis);
  } catch (error) {
    // The client reconnects forever in the background: a failed boot must not leave it open.
    void closeRedis();
    throw error;
  }
}

function wire(
  config: AppConfig,
  log: FastifyBaseLogger,
  overrides: ContainerOverrides,
  redis: Redis,
  closeRedis: () => Promise<unknown>,
): Container {
  const logger = eventLogger(log);
  const db = getFirestoreClient(config);
  const auth = getAuthClient(config);

  const verifier = new FirebaseSessionCookieVerifier(auth);
  const issuer = new FirebaseSessionCookieIssuer(auth);
  const getTenant = new GetTenant(new FirestoreTenantRepository({ db }));

  const generator =
    overrides.generator ??
    createMessageGenerator(config, {
      logger,
      replicaId: config.REPLICA_ID,
      ...(overrides.createModels === undefined ? {} : { createModels: overrides.createModels }),
    });
  const defaultFallback = new DefaultFallbackProvider();

  const suggestMessages = new SuggestMessages({
    generator,
    cache: new RedisSuggestionCache(redis),
    quota: new RedisUsageQuota(redis, systemClock),
    history: new FirestoreSuggestionHistoryRepository({ db }),
    fallback: new TenantFallbackProvider({
      store: new FirestoreTemplateStore({ db }),
      defaults: defaultFallback,
      logger,
    }),
    defaultFallback,
    events: new LogUseCaseEvents(logger),
    clock: systemClock,
    ids: randomUuidGenerator,
    lock: new RedisGenerationLock(redis),
  });

  return {
    authenticate: new AuthenticateRequest(verifier, getTenant),
    createSession: new CreateSession(verifier, issuer, systemClock),
    endSession: new EndSession(verifier, issuer),
    suggestMessages,
    redis,
    // Firestore has no probe on purpose (see AppDeps.probes).
    probes: { redis: () => redis.ping() },
    closables: [closeRedis, () => closeFirebaseClients()],
  };
}
