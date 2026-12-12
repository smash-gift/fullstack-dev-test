import 'server-only';
import { cookies } from 'next/headers';
import { sessionCookieName } from './session-cookie-name';

/**
 * UI hint only: lets the home page choose between the login and the signed-in view without a
 * round trip. It checks only the one cookie name the BFF would read in this deployment, never a
 * value (the credential stays out of page code). It does NOT authenticate: an expired, revoked or
 * forged cookie still shows the signed-in shell, and the first API call (the BFF validates the
 * session) answers 401. Never use it to gate data.
 */
export async function hasSessionHint(): Promise<boolean> {
  const jar = await cookies();
  return jar.has(sessionCookieName());
}
