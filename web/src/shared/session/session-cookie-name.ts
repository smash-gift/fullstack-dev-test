// Deliberately NOT server-only: it holds no credential, only the cookie-name rule, and both the BFF
// (which sets/reads the cookie) and the home page hint (which only checks presence) must agree on
// it. One module means they cannot drift apart.
const PLAIN_NAME = 'session';
// `__Host-` makes the browser itself refuse the cookie unless it is Secure, Path=/ and has no
// Domain: a sibling subdomain cannot overwrite it (cookie tossing). Needs HTTPS, hence the opt-in.
const HOST_NAME = '__Host-session';

/**
 * Secure in production; `COOKIE_SECURE=true` forces it elsewhere (e.g. dev behind a TLS proxy),
 * `COOKIE_SECURE=false` opts out outside production only (plain-http local dev).
 */
export function isSecureCookie(): boolean {
  const flag = process.env.COOKIE_SECURE;
  const production = process.env.NODE_ENV === 'production';
  // The plain `session` cookie is for local http only: without the __Host- prefix a sibling
  // subdomain can overwrite it (cookie tossing), so production refuses to run that way. A plain
  // Error (not BffError): it is a deployment mistake, answered as a logged 500.
  if (production && flag === 'false') {
    throw new Error('COOKIE_SECURE=false is not allowed when NODE_ENV=production');
  }
  if (flag === 'true') return true;
  if (flag === 'false') return false;
  return production;
}

export const cookieNameFor = (secure: boolean): string => (secure ? HOST_NAME : PLAIN_NAME);

/** The one cookie name this deployment issues and reads. */
export const sessionCookieName = (): string => cookieNameFor(isSecureCookie());

/** The legacy plain name, which a Secure deployment must expire on logout. */
export const PLAIN_SESSION_COOKIE_NAME = PLAIN_NAME;
