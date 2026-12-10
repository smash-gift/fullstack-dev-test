import { Redis } from "ioredis";

import { buildApp } from "./app.js";
import { loadConfig } from "./config.js";
import { createOpenAiProvider } from "./llm/openai-provider.js";
import { createUnconfiguredProvider } from "./llm/unconfigured-provider.js";
import { InMemoryMessageBank } from "./suggestions/message-bank.js";
import { RedisMessageBank } from "./suggestions/redis-message-bank.js";

const config = loadConfig();

// Fail fast when Redis is down: a command errors at once instead of waiting in a queue, and the
// bank and the rate limit both carry on without it.
const redis = config.redisUrl
  ? new Redis(config.redisUrl, {
      connectTimeout: 500,
      maxRetriesPerRequest: 1,
      enableOfflineQueue: false,
    })
  : undefined;

const app = buildApp({
  llm: config.openAiApiKey
    ? createOpenAiProvider({ apiKey: config.openAiApiKey, model: config.openAiModel })
    : createUnconfiguredProvider(),
  apiKey: config.internalApiKey,
  logger: true,
  messageBank: redis ? new RedisMessageBank(redis) : new InMemoryMessageBank(),
  redis,
});

if (!config.openAiApiKey) {
  app.log.warn("OPENAI_API_KEY is not set: every request gets fallback suggestions");
}

if (redis) {
  let healthy = true;
  redis.on("ready", () => {
    healthy = true;
    app.log.info("Connected to Redis: message bank and rate limit are shared");
  });
  // ioredis reconnects on its own; log once per outage instead of on every retry.
  redis.on("error", (error) => {
    if (!healthy) return;
    healthy = false;
    app.log.warn({ err: error }, "Redis unavailable: serving without the message bank");
  });
  app.addHook("onClose", async () => {
    await redis.quit();
  });
} else {
  app.log.info("REDIS_URL is not set: message bank and rate limit live in memory");
}

try {
  await app.listen({ port: config.port, host: config.host });
} catch (error) {
  app.log.error(error);
  process.exit(1);
}
