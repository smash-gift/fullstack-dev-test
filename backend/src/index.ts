import { Redis } from "ioredis";
import { pino } from "pino";
import { RedisStore as RateLimitRedisStore } from "rate-limit-redis";
import { MemoryStore, RedisStore, type KeyValueStore } from "./cache/store.js";
import { loadConfig, type Config } from "./config.js";
import { createApp } from "./http/app.js";
import { FakeProvider } from "./llm/fake.js";
import { OpenAIProvider } from "./llm/openai.js";
import type { LlmProvider } from "./llm/provider.js";
import { UnconfiguredProvider } from "./llm/unconfigured.js";
import { SuggestionCache } from "./suggestions/cache.js";
import { SuggestionService } from "./suggestions/service.js";

const config = loadConfig();
const logger = pino({ level: config.LOG_LEVEL });

function createProvider(config: Config): LlmProvider {
  if (config.LLM_PROVIDER === "fake") return new FakeProvider();
  if (!config.OPENAI_API_KEY) {
    logger.warn("OPENAI_API_KEY is not set: every request will be answered with fallback suggestions");
    return new UnconfiguredProvider();
  }
  return new OpenAIProvider(config.OPENAI_API_KEY, config.OPENAI_MODEL);
}

const redis = config.REDIS_URL
  ? new Redis(config.REDIS_URL, {
      enableOfflineQueue: false,
      maxRetriesPerRequest: 1,
      connectTimeout: 2_000,
      lazyConnect: true,
    })
  : undefined;

redis?.on("error", (error) => logger.warn({ err: error }, "redis error"));

await redis?.connect().catch((error) => {
  logger.warn({ err: error }, "redis unavailable at startup: cache and rate limit will fail open until it recovers");
});

const store: KeyValueStore = redis ? new RedisStore(redis) : new MemoryStore();
if (!redis) logger.warn("REDIS_URL is not set: using in-memory cache and rate limit");

const service = new SuggestionService({
  provider: createProvider(config),
  cache: new SuggestionCache(store, config.CACHE_TTL_SECONDS, logger),
  resilience: {
    timeoutMs: config.LLM_TIMEOUT_MS,
    maxRetries: config.LLM_MAX_RETRIES,
    totalBudgetMs: config.LLM_TOTAL_BUDGET_MS,
  },
  logger,
});

const app = createApp({
  service,
  logger,
  trustProxyHops: config.TRUST_PROXY_HOPS,
  rateLimit: {
    windowMs: config.RATE_LIMIT_WINDOW_MS,
    max: config.RATE_LIMIT_MAX,
    ...(redis && {
      store: new RateLimitRedisStore({
        prefix: "ratelimit:",
        sendCommand: (command: string, ...args: string[]) => redis.call(command, ...args) as never,
      }),
    }),
  },
  ...(redis && {
    checkRedis: async () => {
      try {
        return (await redis.ping()) === "PONG";
      } catch {
        return false;
      }
    },
  }),
});

const server = app.listen(config.PORT, () => {
  logger.info({ port: config.PORT, model: config.OPENAI_MODEL, provider: config.LLM_PROVIDER }, "API listening");
});

function shutdown(signal: string) {
  logger.info({ signal }, "shutting down");
  server.close(() => {
    redis?.disconnect();
    process.exit(0);
  });
}

process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));
