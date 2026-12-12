import 'server-only';
import { NextResponse } from 'next/server';
import type { BffError } from './bff-error';
import { clearSessionCookies } from './session-cookie';

/** Every BFF answer carries credentials or user data: no cache, shared or private, may keep it. */
export function noStoreJson(body: unknown, status = 200, headers: HeadersInit = {}): NextResponse {
  const response = NextResponse.json(body, { status, headers });
  response.headers.set('cache-control', 'no-store');
  return response;
}

/** Same envelope as the API (`{ requestId, error: { code, message } }`), so the client has one shape. */
export function errorResponse(error: BffError): NextResponse {
  const { requestId, retryAfter, clearSession } = error.options;
  const response = noStoreJson(
    {
      requestId: requestId ?? crypto.randomUUID(),
      error: { code: error.code, message: error.message },
    },
    error.status,
    retryAfter === undefined ? {} : { 'retry-after': retryAfter },
  );
  if (clearSession) clearSessionCookies(response);
  return response;
}
