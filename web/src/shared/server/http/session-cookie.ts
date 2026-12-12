import 'server-only';
import type { NextRequest, NextResponse } from 'next/server';
import {
  cookieNameFor,
  isSecureCookie,
  PLAIN_SESSION_COOKIE_NAME,
} from '../../session/session-cookie-name';

export { isSecureCookie };

const nameFor = cookieNameFor;
const PLAIN_NAME = PLAIN_SESSION_COOKIE_NAME;

// What the API issues (also the shape the session grant is validated against) is a JWT-like token. Next decodes percent-escapes in cookie values, so a
// crafted `%0d%0a` would otherwise reach Headers.set and throw on every request; anything outside
// this alphabet is treated as no session at all.
export const SESSION_VALUE = /^[A-Za-z0-9._-]{1,4096}$/;

export function readSessionCookie(request: NextRequest): string | undefined {
  const value = request.cookies.get(nameFor(isSecureCookie()))?.value;
  return value !== undefined && SESSION_VALUE.test(value) ? value : undefined;
}

// No `domain` attribute, ever: host-only is what gives each tenant subdomain its own session.
export function setSessionCookie(
  response: NextResponse,
  value: string,
  maxAgeSeconds: number,
): void {
  const secure = isSecureCookie();
  response.cookies.set(nameFor(secure), value, {
    httpOnly: true,
    sameSite: 'lax',
    secure,
    path: '/',
    maxAge: maxAgeSeconds,
  });
}

export function clearSessionCookies(response: NextResponse): void {
  const secure = isSecureCookie();
  response.cookies.set(nameFor(secure), '', {
    httpOnly: true,
    sameSite: 'lax',
    secure,
    path: '/',
    maxAge: 0,
  });
  // A deployment that switched to Secure must not leave the old plain cookie alive.
  if (secure) {
    response.cookies.set(PLAIN_NAME, '', { httpOnly: true, sameSite: 'lax', path: '/', maxAge: 0 });
  }
}
