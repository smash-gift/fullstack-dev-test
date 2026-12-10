import Fastify, { type FastifyInstance, type FastifyServerOptions } from "fastify";

import { registerErrorHandling } from "./http/errors.js";
import type { LlmProvider } from "./llm/llm-provider.js";
import { suggestionsRoutes } from "./suggestions/routes.js";
import {
  createSuggestionService,
  DEFAULT_LLM_CALL_POLICY,
  type LlmCallPolicy,
} from "./suggestions/suggestion-service.js";

export type AppOptions = {
  llm: LlmProvider;
  logger?: FastifyServerOptions["logger"];
  llmCallPolicy?: LlmCallPolicy;
};

/** Builds the HTTP app with its dependencies injected, so tests can pass fakes. */
export function buildApp({
  llm,
  logger = false,
  llmCallPolicy = DEFAULT_LLM_CALL_POLICY,
}: AppOptions): FastifyInstance {
  const app = Fastify({ logger, bodyLimit: 1024 });
  registerErrorHandling(app);
  const service = createSuggestionService({ llm, logger: app.log, policy: llmCallPolicy });

  app.get("/health", async () => ({ status: "ok" }));
  app.register(suggestionsRoutes, { service });

  return app;
}
