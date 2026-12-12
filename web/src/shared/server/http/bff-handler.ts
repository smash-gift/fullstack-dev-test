import 'server-only';
import type { NextRequest, NextResponse } from 'next/server';
import { BffError } from './bff-error';
import { errorResponse } from './json-response';

/**
 * Wraps a Route Handler so every failure leaves as the friendly envelope. Anything that is not a
 * BffError (a bug, a bad API_URL) becomes a bare 500. Server-side failures (>= 500) leave exactly
 * one log line: code, path, the requestId the browser also receives (so a user report can be
 * matched) and the cause's NAME only. Messages and stacks can carry configuration, hostnames or
 * user input, and cookies never get near this code.
 */
export function bffHandler(
  handle: (request: NextRequest) => Promise<NextResponse>,
): (request: NextRequest) => Promise<NextResponse> {
  return async (request) => {
    try {
      return await handle(request);
    } catch (error) {
      const known =
        error instanceof BffError
          ? error
          : new BffError(500, 'INTERNAL_ERROR', {
              causeName: error instanceof Error ? error.name : typeof error,
            });
      const requestId = known.options.requestId ?? crypto.randomUUID();
      if (known.status >= 500) {
        console.error(
          `[bff] ${String(known.status)} ${known.code} ${request.nextUrl.pathname} ` +
            `requestId=${requestId} cause=${known.options.causeName ?? 'none'}`,
        );
      }
      return errorResponse(known.withRequestId(requestId));
    }
  };
}
