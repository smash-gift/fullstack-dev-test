import 'server-only';
import type { NextRequest } from 'next/server';
import { getTrustedProxyHops } from '../../config/server-env';
import { BffError } from './bff-error';

// A hostname (or IPv4) with an optional port. Anything else is refused before it can reach a
// header value or the origin comparison.
const HOST_PATTERN = /^[a-z0-9]([a-z0-9.-]*[a-z0-9])?(:\d{1,5})?$/i;

/** The Host the browser used (the tenant subdomain); the API resolves the tenant from it. */
export function browserHost(request: NextRequest): string {
  const host = request.headers.get('host');
  if (host === null || !HOST_PATTERN.test(host)) {
    throw new BffError(403, 'ORIGIN_MISMATCH');
  }
  return host;
}

// X-Forwarded-Proto is honoured only when a trusted proxy in front of us sets it
// (TRUSTED_PROXY_HOPS > 0): that is the TLS-terminating deployment, where the app itself speaks
// plain http. With no trusted proxy the header is client-controlled and ignored. It would be
// harmless anyway (the browser's own Origin must still match, and a forged header can only come
// from a non-browser client that has no cookie to abuse), but ignoring it keeps the rule simple.
// With a trusted proxy we take the LAST entry (the one it appended).
function browserScheme(request: NextRequest): 'http' | 'https' {
  if (getTrustedProxyHops() > 0) {
    const forwarded = request.headers.get('x-forwarded-proto')?.split(',').at(-1)?.trim();
    if (forwarded === 'http' || forwarded === 'https') return forwarded;
  }
  return request.nextUrl.protocol === 'https:' ? 'https' : 'http';
}

/**
 * CSRF guard for state-changing routes: `Origin` must equal the origin the browser used to reach
 * us (scheme + Host), exactly. SameSite=Lax already blocks cross-site cookie sends, but a sibling
 * tenant subdomain is same-SITE, so only a full origin comparison keeps globex.* from driving
 * acme.*. A missing or `null` Origin is refused: browsers always send it on cross-origin and
 * same-origin POSTs, so its absence means a non-browser client, which has no business here.
 */
export function assertSameOrigin(request: NextRequest): void {
  const origin = request.headers.get('origin');
  const expected = `${browserScheme(request)}://${browserHost(request)}`;
  if (origin !== expected) throw new BffError(403, 'ORIGIN_MISMATCH');
}
