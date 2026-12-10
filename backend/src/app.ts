import Fastify, { type FastifyInstance, type FastifyServerOptions } from "fastify";

import type { LlmProvider } from "./llm/llm-provider.js";
import { suggestionsRoutes } from "./suggestions/routes.js";
import { createSuggestionService } from "./suggestions/suggestion-service.js";

export type AppOptions = {
  llm: LlmProvider;
  logger?: FastifyServerOptions["logger"];
};

/** Builds the HTTP app with its dependencies injected, so tests can pass fakes. */
export function buildApp({ llm, logger = false }: AppOptions): FastifyInstance {
  const app = Fastify({ logger });
  const service = createSuggestionService({ llm });

  app.get("/health", async () => ({ status: "ok" }));
  app.register(suggestionsRoutes, { service });

  return app;
}
