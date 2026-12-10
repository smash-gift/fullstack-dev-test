import type { FastifyPluginAsync } from "fastify";

import { errorBody } from "../http/errors.js";
import { suggestionsRequestSchema } from "./schemas.js";
import type { SuggestionService } from "./suggestion-service.js";

export const suggestionsRoutes: FastifyPluginAsync<{ service: SuggestionService }> = async (
  app,
  { service },
) => {
  app.post("/v1/suggestions", async (request, reply) => {
    const parsed = suggestionsRequestSchema.safeParse(request.body);
    if (!parsed.success) {
      const message = parsed.error.issues[0]?.message ?? "Invalid input.";
      return reply.code(400).send(errorBody("INVALID_INPUT", message));
    }
    return service.suggest(parsed.data);
  });
};
