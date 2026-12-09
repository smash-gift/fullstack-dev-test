import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { ValidationError } from '../../../shared/errors/validation.error.js';
import type { Logger } from '../../../shared/logging/logger.port.js';
import { UnauthenticatedError } from '../../auth/domain/unauthenticated.error.js';
import { suggestionRequestSchema } from './contract.js';
import type {
  ApiError,
  SuggestionRequest,
  SuggestionResponse,
} from './contract.types.js';
import { errorReply, toHttpResponse } from './http-error.mapper.js';
import type {
  HttpHandler,
  HttpReply,
  HttpRequest,
  SuggestionsHandlerDeps,
} from './http.types.js';

const BEARER = /^Bearer\s+(\S+)$/i;
const requestIdSchema = z.uuid();

export function createSuggestionsHandler(
  deps: SuggestionsHandlerDeps,
): HttpHandler {
  return async (request, response) => {
    const requestId = requestIdOf(request);
    const reply = await replyTo(request, requestId, deps);
    response.set('x-request-id', requestId);
    for (const [field, value] of Object.entries(reply.headers)) {
      response.set(field, value);
    }
    response.status(reply.status).json(reply.body);
  };
}

async function replyTo(
  request: HttpRequest,
  requestId: string,
  { services, logger }: SuggestionsHandlerDeps,
): Promise<HttpReply<SuggestionResponse | ApiError>> {
  if (request.method !== 'POST') {
    return errorReply(405, 'INVALID_INPUT', 'Use POST.', requestId, {
      Allow: 'POST',
    });
  }
  try {
    const { suggestMessages, tokenVerifier } = services();
    const uid = await tokenVerifier.verify(bearerToken(request));
    const input = parseBody(request.body);
    const body = await suggestMessages.execute({ input, uid, requestId });
    return { status: 200, headers: {}, body };
  } catch (error) {
    const reply = toHttpResponse(error, requestId);
    logFailure(logger, error, reply);
    return reply;
  }
}

// The caller's id ties our logs to theirs; it must be a uuid to fit the contract.
function requestIdOf(request: HttpRequest): string {
  const parsed = requestIdSchema.safeParse(request.get('x-request-id'));
  return parsed.success ? parsed.data : randomUUID();
}

function bearerToken(request: HttpRequest): string {
  const token = BEARER.exec(request.get('authorization') ?? '')?.[1];
  if (!token) throw new UnauthenticatedError();
  return token;
}

function parseBody(body: unknown): SuggestionRequest {
  const parsed = suggestionRequestSchema.safeParse(body);
  if (!parsed.success) {
    const issues = parsed.error.issues.map(
      (issue) => `${issue.path.join('.') || 'body'}: ${issue.message}`,
    );
    throw new ValidationError(`Invalid request. ${issues.join('; ')}`);
  }
  return parsed.data;
}

// A 4xx is the caller's doing; a 500 is ours, so only it logs the cause.
function logFailure(
  logger: Logger,
  error: unknown,
  { status, body }: HttpReply<ApiError>,
): void {
  if (status < 500) {
    logger.warn('suggestions refused', {
      requestId: body.requestId,
      status,
      code: body.error.code,
    });
    return;
  }
  logger.error('suggestions failed', {
    requestId: body.requestId,
    error: error instanceof Error && error.stack ? error.stack : String(error),
  });
}
