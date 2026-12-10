import type { FastifyPluginAsync } from "fastify";

import { suggestionsRequestSchema } from "./schemas.js";
import type { SuggestionService } from "./suggestion-service.js";

export const suggestionsRoutes: FastifyPluginAsync<{ service: SuggestionService }> = async (
  app,
  { service },
) => {
  app.post("/v1/suggestions", async (request, reply) => {
    const parsed = suggestionsRequestSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({
        error: { code: "INVALID_INPUT", message: "Occasion and relationship are required." },
      });
    }
    return service.suggest(parsed.data);
  });
};
