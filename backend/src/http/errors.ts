import type { ErrorRequestHandler, RequestHandler, Response } from "express";

export type ApiErrorCode = "INVALID_INPUT" | "RATE_LIMITED" | "NOT_FOUND" | "INTERNAL_ERROR";

export interface ApiErrorBody {
  error: {
    code: ApiErrorCode;
    message: string;
    fields?: Record<string, string[]>;
  };
}

export function sendError(
  res: Response,
  status: number,
  code: ApiErrorCode,
  message: string,
  fields?: Record<string, string[]>,
) {
  const body: ApiErrorBody = { error: { code, message, ...(fields && { fields }) } };
  res.status(status).json(body);
}

export const notFoundHandler: RequestHandler = (_req, res) => {
  sendError(res, 404, "NOT_FOUND", "Route not found");
};

export const errorHandler: ErrorRequestHandler = (error, req, res, _next) => {
  const status = typeof error?.status === "number" ? error.status : 500;

  if (status === 400 && error?.type === "entity.parse.failed") {
    sendError(res, 400, "INVALID_INPUT", "Request body must be valid JSON");
    return;
  }
  if (status === 413) {
    sendError(res, 413, "INVALID_INPUT", "Request body is too large");
    return;
  }

  req.log.error({ err: error }, "unhandled error");
  sendError(res, 500, "INTERNAL_ERROR", "Something went wrong. Please try again.");
};
