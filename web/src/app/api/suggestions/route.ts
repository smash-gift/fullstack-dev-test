import 'server-only';
import { requestSuggestions } from '../../../shared/server/api/api-client';
import { BffError } from '../../../shared/server/http/bff-error';
import { bffHandler } from '../../../shared/server/http/bff-handler';
import { noStoreJson } from '../../../shared/server/http/json-response';
import { assertSameOrigin } from '../../../shared/server/http/origin-guard';
import { readJsonBody } from '../../../shared/server/http/read-json-body';
import { isPlainObject } from '../../../shared/server/json';
import { readSessionCookie } from '../../../shared/server/http/session-cookie';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = bffHandler(async (request) => {
  assertSameOrigin(request);
  const session = readSessionCookie(request);
  // Also reached with a present-but-malformed cookie, so clear it: otherwise it would be
  // re-sent forever.
  if (session === undefined) throw new BffError(401, 'UNAUTHORIZED', { clearSession: true });

  // Light check only: the API owns the full validation, so the rules live in one place.
  const payload = await readJsonBody(request);
  if (!isPlainObject(payload)) throw new BffError(400, 'VALIDATION_ERROR');

  try {
    return noStoreJson(await requestSuggestions(request, session, payload));
  } catch (error) {
    // The API refused our cookie (expired, revoked): drop it so the UI falls back to sign-in
    // instead of retrying with a dead credential.
    throw error instanceof BffError && error.status === 401 ? error.withSessionCleared() : error;
  }
});
