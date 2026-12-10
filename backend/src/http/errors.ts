import type { FastifyError, FastifyInstance } from "fastify";

import { RateLimitedError } from "./rate-limit.js";

export type ErrorCode =
  | "INVALID_INPUT"
  | "UNAUTHORIZED"
  | "RATE_LIMITED"
  | "PAYLOAD_TOO_LARGE"
  | "UNSUPPORTED_MEDIA_TYPE"
  | "NOT_FOUND"
  | "INTERNAL_ERROR";

export type ErrorBody = { error: { code: ErrorCode; message: string } };

export function errorBody(code: ErrorCode, message: string): ErrorBody {
  return { error: { code, message } };
}

const GENERIC_MESSAGE = "Something went wrong. Please try again.";

/**
 * Every error leaves the API in one envelope. Client errors get a safe, specific message;
 * anything else is logged and answered with a generic 500, so internals never leak.
 */
export function registerErrorHandling(app: FastifyInstance): void {
  app.setNotFoundHandler((_request, reply) => {
    void reply.code(404).send(errorBody("NOT_FOUND", "Route not found."));
  });

  app.setErrorHandler((error: FastifyError, request, reply) => {
    if (error instanceof RateLimitedError) {
      return reply
        .code(429)
        .header("retry-after", String(error.retryAfterSeconds))
        .send(errorBody("RATE_LIMITED", error.message));
    }
    switch (error.code) {
      case "FST_ERR_CTP_BODY_TOO_LARGE":
        return reply.code(413).send(errorBody("PAYLOAD_TOO_LARGE", "Request body is too large."));
      case "FST_ERR_CTP_INVALID_MEDIA_TYPE":
        return reply
          .code(415)
          .send(errorBody("UNSUPPORTED_MEDIA_TYPE", "Send the request body as JSON."));
      case "FST_ERR_CTP_INVALID_JSON_BODY":
      case "FST_ERR_CTP_EMPTY_JSON_BODY":
        return reply.code(400).send(errorBody("INVALID_INPUT", "Request body is not valid JSON."));
      default:
        if (error.statusCode !== undefined && error.statusCode >= 400 && error.statusCode < 500) {
          return reply.code(400).send(errorBody("INVALID_INPUT", "Invalid request."));
        }
        request.log.error({ err: error }, "Unhandled error");
        return reply.code(500).send(errorBody("INTERNAL_ERROR", GENERIC_MESSAGE));
    }
  });
}
