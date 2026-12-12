import type { FastifyPluginCallback } from 'fastify';
import { z } from 'zod';
import { HttpError, envelopeErrorHandler } from '../../../../shared/platform/http-error.js';
import type { CreateSession, EndSession } from '../../../index.js';
import { sessionCookieFrom, toHttpError } from './auth-failure-http.js';
import { tenantSlugFromForwardedHost } from './forwarded-host.js';

export interface IdentityRoutesOptions {
  createSession: Pick<CreateSession, 'execute'>;
  endSession: Pick<EndSession, 'execute'>;
}

// Firebase ID tokens are ~1 to 2 KiB (claims included); 8 KiB leaves room without letting a
// client push megabytes at the signature check. The body limit matches.
const MAX_ID_TOKEN_LENGTH = 8192;
const BODY_LIMIT_BYTES = 16 * 1024;
const sessionBody = z.object({ idToken: z.string().min(1).max(MAX_ID_TOKEN_LENGTH) }).strict();

// Not public: only the BFF calls these (the API is not exposed), and the BFF sets/clears the
// browser cookie. That is why the cookie value travels in the JSON body.
export const identityRoutes: FastifyPluginCallback<IdentityRoutesOptions> = (
  app,
  { createSession, endSession },
  done,
) => {
  app.setErrorHandler(envelopeErrorHandler);

  app.post('/v1/auth/session', { bodyLimit: BODY_LIMIT_BYTES }, async (request, reply) => {
    const body = sessionBody.safeParse(request.body);
    if (!body.success) {
      throw new HttpError(400, 'VALIDATION_ERROR', 'idToken is required');
    }
    // The route is public, so the subdomain is checked here against the token's claim: otherwise
    // a user of another workspace would get a cookie and only meet the 403 on the next request.
    const result = await createSession.execute(body.data.idToken, {
      requestedTenant: tenantSlugFromForwardedHost(request.headers['x-forwarded-host']),
    });
    if (!result.ok) throw toHttpError(result.error);
    // The body is a bearer credential: no intermediary may store it.
    void reply.header('cache-control', 'no-store');
    return {
      sessionCookie: result.value.sessionCookie,
      expiresAt: result.value.expiresAt.toISOString(),
      maxAgeSeconds: result.value.maxAgeSeconds,
    };
  });

  app.post('/v1/auth/logout', async (request, reply) => {
    const result = await endSession.execute(sessionCookieFrom(request));
    if (!result.ok) throw toHttpError(result.error);
    void reply.header('cache-control', 'no-store');
    return reply.status(204).send();
  });
  done();
};
