import 'server-only';
import { z } from 'zod';
import { createSession } from '../../../../shared/server/api/api-client';
import { BffError } from '../../../../shared/server/http/bff-error';
import { bffHandler } from '../../../../shared/server/http/bff-handler';
import { noStoreJson } from '../../../../shared/server/http/json-response';
import { assertSameOrigin } from '../../../../shared/server/http/origin-guard';
import { readJsonBody } from '../../../../shared/server/http/read-json-body';
import { setSessionCookie } from '../../../../shared/server/http/session-cookie';

// node:net (client IP validation) is not available on the edge runtime.
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// Same bound as the API's own limit on the ID token.
const body = z.object({ idToken: z.string().min(1).max(8192) });

export const POST = bffHandler(async (request) => {
  assertSameOrigin(request);
  const parsed = body.safeParse(await readJsonBody(request));
  if (!parsed.success) throw new BffError(400, 'VALIDATION_ERROR');

  const grant = await createSession(request, parsed.data.idToken);
  // The credential travels only in Set-Cookie (httpOnly): script on the page never sees it.
  const response = noStoreJson({ ok: true });
  setSessionCookie(response, grant.sessionCookie, grant.maxAgeSeconds);
  return response;
});
