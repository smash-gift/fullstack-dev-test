import { createApp } from "./adapters/inbound/http/create-app.js";
import { createJsonLogger } from "./adapters/outbound/logging/json-logger.js";
import { createRedisClient, pingRedis } from "./adapters/outbound/redis/redis-client.js";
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

const app = createApp({ logger, checkRedis: () => pingRedis(redis) });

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
