import type { ErrorRequestHandler } from "express";
import type { Logger } from "../../../application/ports/logger.js";
import { getRequestId } from "./request-id.js";

/** Last-resort handler: exceptions are bugs and become a generic 500 with no technical detail. */
export function errorHandler(logger: Logger): ErrorRequestHandler {
  return (err: unknown, _req, res, next) => {
    if (res.headersSent) {
      next(err);
      return;
    }
    const requestId = getRequestId(res);
    logger.error({ msg: "unhandled error", requestId, err });
    res.status(500).json({
      error: { code: "INTERNAL_ERROR", message: "Something went wrong" },
      requestId,
    });
  };
}
