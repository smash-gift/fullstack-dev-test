import express, { type RequestHandler } from "express";
import { sendError } from "./error-response.js";

export const INVALID_BODY_MESSAGE = "Invalid request body";

function isClientError(err: unknown): boolean {
  const status = (err as { status?: unknown }).status;
  return typeof status === "number" && status >= 400 && status < 500;
}

/** Parses a small JSON body; malformed, oversized or badly encoded bodies are invalid input. */
export function jsonBody(): RequestHandler {
  const parse = express.json({ limit: "10kb" });
  return (req, res, next) => {
    parse(req, res, (err?: unknown) => {
      if (err && isClientError(err)) {
        sendError(res, 400, "INVALID_INPUT", INVALID_BODY_MESSAGE);
        return;
      }
      next(err);
    });
  };
}
