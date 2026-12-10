import rateLimit from "@fastify/rate-limit";
import type { FastifyInstance, FastifyRequest } from "fastify";
import type { Redis } from "ioredis";

import { hasValidApiKey } from "./api-key-auth.js";

export type RateLimitPolicy = {
  /** Requests allowed per client within the window. */
  max: number;
  timeWindowMs: number;
};

export const DEFAULT_RATE_LIMIT_POLICY: RateLimitPolicy = { max: 10, timeWindowMs: 60_000 };

export class RateLimitedError extends Error {
  readonly statusCode = 429;

  constructor(readonly retryAfterSeconds: number) {
    super(`Too many requests. Please try again in ${retryAfterSeconds} seconds.`);
    this.name = "RateLimitedError";
  }
}

/**
 * The client IP that counts against the limit. `x-forwarded-for` is trusted only on requests
 * that carry the shared secret: the web app sets it, and nobody else can.
 */
export function clientKey(request: FastifyRequest, apiKey: string): string {
  const forwarded = request.headers["x-forwarded-for"];
  if (typeof forwarded === "string" && hasValidApiKey(request, apiKey)) {
    const clientIp = forwarded.split(",")[0]?.trim();
    if (clientIp) return clientIp;
  }
  return request.ip;
}

export async function registerRateLimit(
  app: FastifyInstance,
  apiKey: string,
  policy: RateLimitPolicy,
  redis?: Redis,
): Promise<void> {
  await app.register(rateLimit, {
    max: policy.max,
    timeWindow: policy.timeWindowMs,
    // With Redis, every instance shares the counters. If Redis is down, requests are let through
    // rather than refused: the limit is a cost guard, not worth an outage.
    ...(redis && { redis, nameSpace: "rate-limit:", skipOnError: true }),
    keyGenerator: (request) => clientKey(request, apiKey),
    errorResponseBuilder: (_request, context) =>
      new RateLimitedError(Math.max(1, Math.ceil(context.ttl / 1000))),
  });
}
