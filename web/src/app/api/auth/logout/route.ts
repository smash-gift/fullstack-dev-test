import 'server-only';
import { endSession } from '../../../../shared/server/api/api-client';
import { bffHandler } from '../../../../shared/server/http/bff-handler';
import { noStoreJson } from '../../../../shared/server/http/json-response';
import { assertSameOrigin } from '../../../../shared/server/http/origin-guard';
import {
  clearSessionCookies,
  readSessionCookie,
} from '../../../../shared/server/http/session-cookie';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = bffHandler(async (request) => {
  // Before anything else: a cross-site page must not be able to log the user out either.
  assertSameOrigin(request);
  const session = readSessionCookie(request);
  // Revoke upstream when we can, but never let the API's mood decide whether the user is logged
  // out of this browser.
  if (session !== undefined) await endSession(request, session);

  const response = noStoreJson({ ok: true });
  clearSessionCookies(response);
  return response;
});
