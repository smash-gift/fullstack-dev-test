import { SuggestionRequestSchema, type SuggestionResponse } from "@gift/contracts";
import { Router } from "express";
import type { GenerateSuggestions } from "../../../application/generate-suggestions.js";
import type { Logger } from "../../../application/ports/logger.js";
import { sendError } from "./error-response.js";
import { INVALID_BODY_MESSAGE, jsonBody } from "./json-body.js";
import { suggestionsRateLimit, type RateLimitSettings } from "./rate-limit.js";
import { getRequestId } from "./request-id.js";

export interface SuggestionsRouterDeps {
  generateSuggestions: GenerateSuggestions;
  rateLimit: RateLimitSettings;
  logger: Logger;
}

/** POST /suggestions: rate limit, then parse, validate and run the use case. */
export function suggestionsRouter(deps: SuggestionsRouterDeps): Router {
  const router = Router();
  const limiter = suggestionsRateLimit(deps.rateLimit, deps.logger);

  router.post("/suggestions", limiter, jsonBody(), async (req, res) => {
    const parsed = SuggestionRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      // Issues on the body itself (not an object) have no path and name no field.
      const fields = [...new Set(parsed.error.issues.flatMap((i) => i.path.slice(0, 1)))].map(
        String,
      );
      const message = fields.length ? "Please check the highlighted fields" : INVALID_BODY_MESSAGE;
      sendError(res, 400, "INVALID_INPUT", message, fields);
      return;
    }

    const requestId = getRequestId(res);
    const { result, cache } = await deps.generateSuggestions({ ...parsed.data, requestId });
    const body: SuggestionResponse = {
      suggestions: result.suggestions,
      source: result.source,
      ...(result.source === "fallback" ? { category: result.category } : {}),
      requestId,
    };
    res.setHeader("X-Cache", cache);
    res.json(body);
  });

  return router;
}
