import type { FastifyPluginCallback, FastifyRequest } from 'fastify';
import { HttpError } from '../../../../shared/platform/http-error.js';
import '../../../../shared/platform/tenant-context.js';
import type { AuthenticateRequest } from '../../../index.js';
import { sessionCookieFrom, toHttpError } from './auth-failure-http.js';
import { tenantSlugFromForwardedHost } from './forwarded-host.js';

export interface AuthPluginOptions {
  authenticate: Pick<AuthenticateRequest, 'execute'>;
}

// Public by exact route PATTERN (routeOptions.url), not by the raw URL or a prefix: the pattern
// is what the router matched, so encoded slashes cannot make a protected route look public, and
// a new `/health...` or `/v1/auth/...` route is protected until someone lists it here on purpose.
// An undefined pattern (unmatched path) is protected too: an unknown path without a session gets
// 401 before 404, so the API cannot be probed for routes.
const PUBLIC_ROUTES: ReadonlySet<string> = new Set([
  '/health/live',
  '/health/ready',
  '/v1/auth/session',
  '/v1/auth/logout',
]);
const isPublic = (request: FastifyRequest): boolean => {
  const pattern = request.routeOptions.url;
  return pattern !== undefined && PUBLIC_ROUTES.has(pattern);
};

const forbidden = () => new HttpError(403, 'FORBIDDEN', 'Access is not allowed');

// Session cookie (sent as Bearer by the BFF) -> verified claim -> tenant context. The tenant
// comes only from the verified claim; the subdomain can only AGREE with it (else 403), and
// body, query and other headers are never read for a tenant. Runs in onRequest so an
// unauthenticated request is rejected before its body is parsed.
// Not wrapped by fastify-plugin: it is not a dependency, and setting `skip-override` (below) is
// exactly what it does, so the decoration and hook apply to routes registered after this plugin
// on the parent instance. Hence the plugin MUST be registered before every route module: a
// route registered earlier is not protected. The composition root's order is tested in 6.6.
export const authPlugin: FastifyPluginCallback<AuthPluginOptions> = (
  app,
  { authenticate },
  done,
) => {
  app.decorateRequest('tenantContext', undefined);

  app.addHook('onRequest', async (request) => {
    if (isPublic(request)) return;
    const result = await authenticate.execute(sessionCookieFrom(request));
    if (!result.ok) {
      if (result.error.code === 'auth-unavailable' && result.error.cause !== undefined) {
        // Name and code only: provider messages can carry request details.
        request.log.error(
          { errName: result.error.cause.name, errCode: result.error.cause.code },
          'authentication unavailable',
        );
      }
      throw toHttpError(result.error);
    }
    const slug = tenantSlugFromForwardedHost(request.headers['x-forwarded-host']);
    if (slug === undefined || slug !== result.value.tenant.id.value) throw forbidden();
    request.tenantContext = result.value;
  });
  done();
};

(authPlugin as unknown as Record<symbol, boolean>)[Symbol.for('skip-override')] = true;
