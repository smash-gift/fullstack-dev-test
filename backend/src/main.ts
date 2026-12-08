import { createApp } from "./adapters/inbound/http/create-app.js";
import { createFakeLlmProvider } from "./adapters/outbound/fake/fake-llm-provider.js";
import { keepConnectionsAlive } from "./adapters/outbound/gemini/keep-alive.js";
import { createGeminiLlmProvider } from "./adapters/outbound/gemini/gemini-llm-provider.js";
import { PROMPT_VERSION } from "./adapters/outbound/gemini/prompt.js";
import { createJsonLogger } from "./adapters/outbound/logging/json-logger.js";
import { createRedisClient, pingRedis } from "./adapters/outbound/redis/redis-client.js";
import { createRedisRateLimitStore } from "./adapters/outbound/redis/redis-rate-limit-store.js";
import { createRedisSuggestionPool } from "./adapters/outbound/redis/redis-suggestion-pool.js";
import { createGenerateSuggestions } from "./application/generate-suggestions.js";
import { loadEnv } from "./config/env.js";

// Composition root: manual dependency injection (SPEC §5).
const logger = createJsonLogger();
const env = loadEnv();

if (env.LLM_PROVIDER === "gemini" && !env.GEMINI_API_KEY) {
  logger.warn({ msg: "GEMINI_API_KEY is not set: the backend will only serve fallback messages" });
}

const redis = createRedisClient(env.REDIS_URL, logger);
redis.connect().catch((err: unknown) => {
  logger.warn({ msg: "initial Redis connection failed; retrying in the background", err });
});

keepConnectionsAlive();

const llm =
  env.LLM_PROVIDER === "fake"
    ? createFakeLlmProvider()
    : createGeminiLlmProvider({ apiKey: env.GEMINI_API_KEY, model: env.LLM_MODEL });

const generateSuggestions = createGenerateSuggestions({
  llm,
  pool: createRedisSuggestionPool(redis),
  clock: { now: Date.now },
  random: { next: Math.random },
  logger,
  config: {
    // Fake messages get their own pool keys, so a real run never serves them.
    model: env.LLM_PROVIDER === "fake" ? "fake" : env.LLM_MODEL,
    promptVersion: PROMPT_VERSION,
    llmTimeoutMs: env.LLM_TIMEOUT_MS,
    requestDeadlineMs: env.REQUEST_DEADLINE_MS,
    poolSize: env.POOL_SIZE,
    poolTtlSeconds: env.POOL_TTL_SECONDS,
  },
});

const app = createApp({
  logger,
  checkRedis: () => pingRedis(redis),
  generateSuggestions,
  rateLimit: {
    limitPerMinute: env.RATE_LIMIT_PER_MINUTE,
    store: createRedisRateLimitStore(redis),
  },
});

const server = app.listen(env.PORT, () => {
  logger.info({
    msg: "backend listening",
    port: env.PORT,
    appEnv: env.APP_ENV,
    llmProvider: env.LLM_PROVIDER,
    llmModel: env.LLM_MODEL,
  });
});

function shutdown(signal: string) {
  logger.info({ msg: "shutting down", signal });
  server.close(() => {
    redis
      .close()
      .catch(() => undefined)
      .finally(() => process.exit(0));
  });
  setTimeout(() => process.exit(1), 10_000).unref();
}

process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));
