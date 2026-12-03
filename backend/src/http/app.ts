import express from "express";
import type { Store } from "express-rate-limit";
import helmet from "helmet";
import type { Logger } from "pino";
import { pinoHttp } from "pino-http";
import { z } from "zod";
import { suggestionRequestSchema } from "../suggestions/schemas.js";
import type { SuggestionService } from "../suggestions/service.js";
import { errorHandler, notFoundHandler, sendError } from "./errors.js";
import { createRateLimiter } from "./rate-limit.js";

export interface AppDeps {
  service: SuggestionService;
  logger: Logger;
  rateLimit: { windowMs: number; max: number; store?: Store };
  trustProxyHops: number;
  checkRedis?: () => Promise<boolean>;
}

export function createApp({ service, logger, rateLimit, trustProxyHops, checkRedis }: AppDeps) {
  const app = express();

  app.set("trust proxy", trustProxyHops);
  app.disable("x-powered-by");
  app.use(helmet());
  app.use(pinoHttp({ logger }));
  app.use(express.json({ limit: "1kb" }));

  app.get("/healthz", async (_req, res) => {
    const redis = checkRedis ? ((await checkRedis()) ? "up" : "down") : "not_configured";
    res.json({ status: "ok", redis });
  });

  app.post("/v1/suggestions", createRateLimiter(rateLimit), async (req, res) => {
    const parsed = suggestionRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      const { fieldErrors } = z.flattenError(parsed.error);
      sendError(res, 400, "INVALID_INPUT", "Invalid occasion or relationship", fieldErrors as Record<string, string[]>);
      return;
    }

    res.json(await service.suggest(parsed.data));
  });

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
