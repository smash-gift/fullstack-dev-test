import type { ErrorCode, ErrorResponse } from "@gift/contracts";
import type { Response } from "express";
import { getRequestId } from "./request-id.js";

/** Every error body has this shape (SPEC §4.2) and carries no technical detail. */
export function sendError(
  res: Response,
  status: number,
  code: ErrorCode,
  message: string,
  fields?: string[],
): void {
  const body: ErrorResponse = {
    error: { code, message, ...(fields?.length ? { fields } : {}) },
    requestId: getRequestId(res),
  };
  res.status(status).json(body);
}
