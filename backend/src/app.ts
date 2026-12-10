import Fastify, { type FastifyInstance, type FastifyServerOptions } from "fastify";
import type { Redis } from "ioredis";

import { registerApiKeyAuth } from "./http/api-key-auth.js";
import { registerErrorHandling } from "./http/errors.js";
import {
  DEFAULT_RATE_LIMIT_POLICY,
  registerRateLimit,
  type RateLimitPolicy,
} from "./http/rate-limit.js";
import type { LlmProvider } from "./llm/llm-provider.js";
import { InMemoryMessageBank, type MessageBank } from "./suggestions/message-bank.js";
import { suggestionsRoutes } from "./suggestions/routes.js";
import {
  createSuggestionService,
  DEFAULT_LLM_CALL_POLICY,
  type LlmCallPolicy,
  type Random,
} from "./suggestions/suggestion-service.js";

export type AppOptions = {
  llm: LlmProvider;
  /** Shared secret the web app sends in `x-api-key`. */
  apiKey: string;
  logger?: FastifyServerOptions["logger"];
  llmCallPolicy?: LlmCallPolicy;
  rateLimitPolicy?: RateLimitPolicy;
  /** Where LLM messages for preset pairs are kept and shared. */
  messageBank?: MessageBank;
  /** Shares the rate-limit counters between instances. Without it, they live in memory. */
  redis?: Redis;
  /** Random source for picking messages and prompt angles, so tests can be deterministic. */
  random?: Random;
};

/** Builds the HTTP app with its dependencies injected, so tests can pass fakes. */
export function buildApp({
  llm,
  apiKey,
  logger = false,
  llmCallPolicy = DEFAULT_LLM_CALL_POLICY,
  rateLimitPolicy = DEFAULT_RATE_LIMIT_POLICY,
  messageBank = new InMemoryMessageBank(),
  redis,
  random = Math.random,
}: AppOptions): FastifyInstance {
  // 4 KB fits the occasion, the relationship and up to 100 seen message ids.
  const app = Fastify({ logger, bodyLimit: 4096 });
  registerErrorHandling(app);
  registerApiKeyAuth(app, apiKey);
  const service = createSuggestionService({
    llm,
    logger: app.log,
    policy: llmCallPolicy,
    bank: messageBank,
    random,
  });

  // Routes are registered after the rate limiter so its onRoute hook sees them.
  app.register(async (instance) => {
    await registerRateLimit(instance, apiKey, rateLimitPolicy, redis);
    instance.get("/health", { config: { public: true, rateLimit: false } }, async () => ({
      status: "ok",
    }));
    await instance.register(suggestionsRoutes, { service });
  });

  return app;
}
