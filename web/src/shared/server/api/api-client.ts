import 'server-only';
import type { NextRequest } from 'next/server';
import { z } from 'zod';
import { BffError } from '../http/bff-error';
import { buildUpstreamHeaders } from '../http/forwarded-headers';
import { SESSION_VALUE } from '../http/session-cookie';
import { isPlainObject } from '../json';
import { postToApi } from './post-to-api';
import { toBffError } from './upstream-error';

// The only module that knows the API's routes. Importable from `web/src/app/api/**` alone
// (dependency-cruiser rule `bff-server-only-from-route-handlers`): the browser bundle must never
// hold the API URL, the session credential or the forwarding logic.

const sessionGrant = z.object({
  // A value we could not read back from the cookie jar would be a session nobody can use.
  sessionCookie: z.string().regex(SESSION_VALUE),
  // Firebase session cookies live 14 days at most; anything else is not our API.
  maxAgeSeconds: z
    .number()
    .int()
    .min(1)
    .max(14 * 24 * 60 * 60),
});
export type SessionGrant = z.infer<typeof sessionGrant>;

/** Exchanges a Firebase ID token for the API's session cookie value. */
export async function createSession(request: NextRequest, idToken: string): Promise<SessionGrant> {
  const reply = await postToApi('/v1/auth/session', {
    headers: buildUpstreamHeaders(request, { json: true }),
    body: JSON.stringify({ idToken }),
  });
  if (reply.status !== 200) throw toBffError(reply);
  // A 200 that is not the contract must not become a cookie.
  const grant = sessionGrant.safeParse(reply.body);
  if (!grant.success) throw new BffError(502, 'UPSTREAM_ERROR');
  return grant.data;
}

/** Best effort: the BFF clears its cookie whatever happens here, so failures are swallowed. */
export async function endSession(request: NextRequest, sessionCookie: string): Promise<void> {
  try {
    await postToApi('/v1/auth/logout', {
      headers: buildUpstreamHeaders(request, { bearer: sessionCookie }),
    });
  } catch {
    // Timeout or network failure: the local cookie is cleared by the caller regardless.
  }
}

/** Relays the suggestions request; the API validates the payload fully. */
export async function requestSuggestions(
  request: NextRequest,
  sessionCookie: string,
  payload: Record<string, unknown>,
): Promise<Record<string, unknown>> {
  const reply = await postToApi('/v1/suggestions', {
    headers: buildUpstreamHeaders(request, { bearer: sessionCookie, json: true }),
    body: JSON.stringify(payload),
  });
  if (reply.status !== 200) throw toBffError(reply);
  if (!isPlainObject(reply.body)) throw new BffError(502, 'UPSTREAM_ERROR');
  return reply.body;
}
