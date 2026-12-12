import type { FastifyRequest } from 'fastify';
import { HttpError } from '../../../../shared/platform/http-error.js';
import type { AuthFailure, CreateSessionFailure } from '../../../index.js';

// Fixed public messages: nothing about the token, cookie or tenant is ever echoed to the client.
export function toHttpError(failure: CreateSessionFailure | AuthFailure): HttpError {
  switch (failure.code) {
    case 'unauthenticated':
      return new HttpError(401, 'UNAUTHORIZED', 'Authentication is required');
    case 'recent-sign-in-required':
      return new HttpError(401, 'RECENT_SIGN_IN_REQUIRED', 'Sign in again to continue');
    case 'forbidden':
      return failure.reason === 'tenant-inactive'
        ? new HttpError(403, 'TENANT_INACTIVE', 'This tenant is not active')
        : new HttpError(403, 'FORBIDDEN', 'Access is not allowed');
    case 'auth-unavailable':
      return new HttpError(503, 'AUTH_UNAVAILABLE', 'Authentication is temporarily unavailable');
  }
}

// The BFF forwards the browser's session cookie as a bearer credential. A header (not a Cookie
// the API would parse) keeps the API free of cookie handling: the BFF owns the browser cookie.
export function sessionCookieFrom(request: FastifyRequest): string | undefined {
  const header = request.headers.authorization;
  if (header === undefined) return undefined;
  const match = /^bearer (\S+)$/i.exec(header);
  return match?.[1];
}
