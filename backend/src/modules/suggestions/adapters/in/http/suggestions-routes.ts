import type { FastifyPluginCallback } from 'fastify';
import {
  HttpError,
  envelopeErrorHandler,
  sendError,
} from '../../../../shared/platform/http-error.js';
import { requireTenantContext } from '../../../../shared/platform/tenant-context.js';
import type { SuggestMessages } from '../../../application/suggest-messages.js';
import { toSuggestMessagesInput } from './suggestions-request.js';

export interface SuggestionsRoutesOptions {
  // Only what the route needs, so tests can pass a stub and the real use case still fits.
  suggestMessages: Pick<SuggestMessages, 'execute'>;
}

// Suggestion requests are tiny; the adapter owns its limit so it holds even if the app-wide one
// is raised for another route.
const BODY_LIMIT_BYTES = 16 * 1024;

export const suggestionsRoutes: FastifyPluginCallback<SuggestionsRoutesOptions> = (
  app,
  { suggestMessages },
  done,
) => {
  // Encapsulated: covers malformed JSON and oversized bodies raised before the handler runs.
  app.setErrorHandler(envelopeErrorHandler);
  // Fails closed with 401 when no auth plugin set a tenant context.
  app.addHook('preHandler', (request, _reply, hookDone) => {
    try {
      requireTenantContext(request);
      hookDone();
    } catch (error) {
      hookDone(error as Error);
    }
  });

  app.post('/v1/suggestions', { bodyLimit: BODY_LIMIT_BYTES }, async (request, reply) => {
    const context = requireTenantContext(request);
    const input = toSuggestMessagesInput(request.body, context);
    if (!input.ok) {
      throw new HttpError(400, 'VALIDATION_ERROR', `${input.error.field} ${input.error.message}`);
    }
    const result = await suggestMessages.execute(input.value);
    if (!result.ok) {
      // RFC 9110: a non-negative integer, so round up and never send 0 or a fraction.
      const seconds = Math.max(1, Math.ceil(result.error.retryAfterSeconds));
      // Header before send(): once the reply is sent, later header calls are silently lost.
      void reply.header('retry-after', String(seconds));
      return sendError(request, reply, 429, result.error.code, 'Monthly quota exceeded');
    }
    // The body's requestId is the server-generated id of the persisted history entry (design #14;
    // feedback refers to it), never the client's x-request-id, so it differs from request.id.
    // One log line ties the two together for tracing.
    request.log.info({ historyRequestId: result.value.requestId }, 'suggestions served');
    return result.value;
  });
  done();
};
