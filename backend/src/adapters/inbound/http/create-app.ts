import express, { Router, type Express } from "express";
import type { GenerateSuggestions } from "../../../application/generate-suggestions.js";
import type { Logger } from "../../../application/ports/logger.js";
import { errorHandler } from "./error-handler.js";
import { sendError } from "./error-response.js";
import { healthRouter } from "./health.js";
import type { RateLimitSettings } from "./rate-limit.js";
import { requestId } from "./request-id.js";
import { suggestionsRouter } from "./suggestions.js";

export interface AppDeps {
  logger: Logger;
  checkRedis: () => Promise<boolean>;
  generateSuggestions: GenerateSuggestions;
  rateLimit: RateLimitSettings;
  /** Extra routes mounted before the 404 and error handlers (test-only routes). */
  extraRoutes?: (router: Router) => void;
}

/** Builds the Express app without listening, so tests can drive it with Supertest. */
export function createApp(deps: AppDeps): Express {
  const app = express();
  app.disable("x-powered-by");
  // Only the private network where Next runs may set X-Forwarded-For (SPEC §10).
  app.set("trust proxy", "loopback, uniquelocal");

  app.use(requestId);
  app.use(healthRouter(deps.checkRedis));
  app.use(suggestionsRouter(deps));

  if (deps.extraRoutes) {
    const router = Router();
    deps.extraRoutes(router);
    app.use(router);
  }

  // The contract has no "not found" code; an unknown route is a bad request.
  app.use((_req, res) => sendError(res, 404, "INVALID_INPUT", "Not found"));
  app.use(errorHandler(deps.logger));
  return app;
}
