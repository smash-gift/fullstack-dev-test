import Fastify, { type FastifyInstance, type FastifyServerOptions } from "fastify";

import { registerApiKeyAuth } from "./http/api-key-auth.js";
import { registerErrorHandling } from "./http/errors.js";
import {
  DEFAULT_RATE_LIMIT_POLICY,
  registerRateLimit,
  type RateLimitPolicy,
} from "./http/rate-limit.js";
import type { LlmProvider } from "./llm/llm-provider.js";
import { suggestionsRoutes } from "./suggestions/routes.js";
import {
  createSuggestionService,
  DEFAULT_LLM_CALL_POLICY,
  type LlmCallPolicy,
} from "./suggestions/suggestion-service.js";

export type AppOptions = {
  llm: LlmProvider;
  /** Shared secret the web app sends in `x-api-key`. */
  apiKey: string;
  logger?: FastifyServerOptions["logger"];
  llmCallPolicy?: LlmCallPolicy;
  rateLimitPolicy?: RateLimitPolicy;
};

/** Builds the HTTP app with its dependencies injected, so tests can pass fakes. */
export function buildApp({
  llm,
  apiKey,
  logger = false,
  llmCallPolicy = DEFAULT_LLM_CALL_POLICY,
  rateLimitPolicy = DEFAULT_RATE_LIMIT_POLICY,
}: AppOptions): FastifyInstance {
  const app = Fastify({ logger, bodyLimit: 1024 });
  registerErrorHandling(app);
  registerApiKeyAuth(app, apiKey);
  const service = createSuggestionService({ llm, logger: app.log, policy: llmCallPolicy });

  // Routes are registered after the rate limiter so its onRoute hook sees them.
  app.register(async (instance) => {
    await registerRateLimit(instance, apiKey, rateLimitPolicy);
    instance.get("/health", { config: { public: true, rateLimit: false } }, async () => ({
      status: "ok",
    }));
    await instance.register(suggestionsRoutes, { service });
  });

  return app;
}
