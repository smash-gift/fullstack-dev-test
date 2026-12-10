import { createHash, timingSafeEqual } from "node:crypto";

import type { FastifyInstance, FastifyRequest } from "fastify";

import { errorBody } from "./errors.js";

declare module "fastify" {
  interface FastifyContextConfig {
    /** Route reachable without the shared API key (health checks). */
    public?: boolean;
  }
}

function digest(value: string): Buffer {
  return createHash("sha256").update(value).digest();
}

/** Constant-time check of the `x-api-key` header against the shared secret. */
export function hasValidApiKey(request: FastifyRequest, apiKey: string): boolean {
  const header = request.headers["x-api-key"];
  if (typeof header !== "string") return false;
  return timingSafeEqual(digest(header), digest(apiKey));
}

/**
 * Only the web app knows the shared secret, so only it can call the API.
 * Routes marked `config: { public: true }` skip the check.
 */
export function registerApiKeyAuth(app: FastifyInstance, apiKey: string): void {
  app.addHook("onRequest", (request, reply, done) => {
    if (request.routeOptions.config.public === true || hasValidApiKey(request, apiKey)) {
      done();
      return;
    }
    void reply.code(401).send(errorBody("UNAUTHORIZED", "Missing or invalid API key."));
  });
}
