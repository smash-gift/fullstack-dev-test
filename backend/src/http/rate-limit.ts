import { rateLimit, type Store } from "express-rate-limit";
import { sendError } from "./errors.js";

export interface RateLimitOptions {
  windowMs: number;
  max: number;
  store?: Store;
}

export function createRateLimiter({ windowMs, max, store }: RateLimitOptions) {
  return rateLimit({
    windowMs,
    limit: max,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    passOnStoreError: true,
    ...(store && { store }),
    handler: (_req, res) => {
      sendError(res, 429, "RATE_LIMITED", "Too many requests. Please wait a moment and try again.");
    },
  });
}
