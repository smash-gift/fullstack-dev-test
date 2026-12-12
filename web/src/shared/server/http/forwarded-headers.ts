import 'server-only';
import { isIP } from 'node:net';
import type { NextRequest } from 'next/server';
import { getTrustedProxyHops } from '../../config/server-env';
import { browserHost } from './origin-guard';

/**
 * The client IP, or undefined when it cannot be trusted.
 *
 * Next.js sets X-Forwarded-For only when the request does not already carry one, so with the
 * browser talking straight to Next.js every entry is client-controlled. `TRUSTED_PROXY_HOPS` says
 * how many reverse proxies of ours sit in front of this server (each appends the peer it saw):
 * - 0 (default): ignore the header completely and send none. The API then sees the BFF's own
 *   address, so its per-IP limits count the whole web tier as one client. That is the price of
 *   not letting a browser pick its own IP; the per-tenant quota still applies.
 * - N > 0: take the Nth entry from the RIGHT, the one appended by the outermost trusted proxy;
 *   entries to its left are whatever the client or earlier hops claimed. Only valid when the web
 *   port is reachable ONLY through those proxies, otherwise a client can send its own header and
 *   the entry at that position is theirs again.
 * Anything that is not an IP literal is dropped.
 */
export function clientIp(request: NextRequest): string | undefined {
  const hops = getTrustedProxyHops();
  if (hops === 0) return undefined;
  const entry = request.headers.get('x-forwarded-for')?.split(',').at(-hops)?.trim();
  return entry !== undefined && isIP(entry) !== 0 ? entry : undefined;
}

export interface UpstreamHeaderOptions {
  readonly bearer?: string;
  readonly json?: boolean;
}

/**
 * Headers for the API call, built from scratch: the browser's Cookie, Origin, Referer and the
 * like are never relayed. X-Forwarded-For is OVERWRITTEN with the single validated IP, never
 * appended to, so a client cannot poison the API's per-IP rate limit.
 */
export function buildUpstreamHeaders(
  request: NextRequest,
  { bearer, json = false }: UpstreamHeaderOptions = {},
): Headers {
  const headers = new Headers({
    accept: 'application/json',
    'x-forwarded-host': browserHost(request),
  });
  const ip = clientIp(request);
  if (ip !== undefined) headers.set('x-forwarded-for', ip);
  if (json) headers.set('content-type', 'application/json');
  if (bearer !== undefined) headers.set('authorization', `Bearer ${bearer}`);
  return headers;
}
