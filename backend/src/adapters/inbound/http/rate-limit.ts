import type { RequestHandler } from "express";
import { rateLimit, type Store } from "express-rate-limit";
import type { Logger } from "../../../application/ports/logger.js";
import { sendError } from "./error-response.js";

export interface RateLimitSettings {
  limitPerMinute: number;
  /** Defaults to the library's in-memory store. */
  store?: Store;
}

/** Per client IP limit (SPEC §10). A failing store never blocks requests. */
export function suggestionsRateLimit(settings: RateLimitSettings, logger: Logger): RequestHandler {
  // The library reports store failures through `error`; for us they are warnings.
  const warn = (err: unknown, detail?: string) =>
    logger.warn({ msg: "rate limiter problem", detail, err });

  return rateLimit({
    windowMs: 60_000,
    limit: settings.limitPerMinute,
    store: settings.store,
    passOnStoreError: true,
    // RateLimit-Limit, -Remaining, -Reset and -Policy, plus Retry-After on 429.
    standardHeaders: "draft-6",
    legacyHeaders: false,
    logger: { warn, error: warn },
    handler: (_req, res) => {
      sendError(res, 429, "RATE_LIMITED", "Too many requests. Please try again shortly.");
    },
  });
}
