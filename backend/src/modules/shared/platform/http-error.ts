import type { FastifyError, FastifyReply, FastifyRequest } from 'fastify';

export interface ErrorEnvelope {
  readonly requestId: string;
  readonly error: { readonly code: string; readonly message: string };
}

// An error we raised on purpose with the public status/code/message (e.g. the auth hook's 401,
// 403, 503). Only this type passes through the handler as is: any other error carrying a
// `statusCode` (a library, a provider SDK) is not trusted to choose what the client sees.
export class HttpError extends Error {
  constructor(
    readonly statusCode: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = 'HttpError';
  }
}

export const sendError = (
  request: FastifyRequest,
  reply: FastifyReply,
  status: number,
  code: string,
  message: string,
): FastifyReply => {
  const body: ErrorEnvelope = { requestId: request.id, error: { code, message } };
  return reply.status(status).send(body);
};

// Provider errors can echo the prompt (which holds user free text) in `message`, so we log the
// name, code and stack frames only, never the message line.
function safeErrorFields(error: unknown): Record<string, unknown> {
  if (!(error instanceof Error)) return { errName: typeof error };
  const frames = (error.stack ?? '')
    .split('\n')
    .filter((line) => /^\s+at /.test(line))
    .slice(0, 10);
  const code = (error as { code?: unknown }).code;
  return { errName: error.name, errCode: typeof code === 'string' ? code : undefined, frames };
}

const isFastifyError = (error: unknown): error is FastifyError => {
  const code = (error as { code?: unknown } | null)?.code;
  return error instanceof Error && typeof code === 'string' && code.startsWith('FST_');
};

// Every error leaves through the same envelope with fixed messages: framework messages can echo
// user input and stacks never reach the client.
export function envelopeErrorHandler(
  error: unknown,
  request: FastifyRequest,
  reply: FastifyReply,
): FastifyReply {
  if (error instanceof HttpError) {
    return sendError(request, reply, error.statusCode, error.code, error.message);
  }
  if (isFastifyError(error)) {
    const status = error.statusCode;
    if (status === 413) {
      return sendError(request, reply, 413, 'PAYLOAD_TOO_LARGE', 'Request body is too large');
    }
    if (status === 415) {
      return sendError(request, reply, 415, 'UNSUPPORTED_MEDIA_TYPE', 'Use application/json');
    }
    if (typeof status === 'number' && status >= 400 && status < 500) {
      // Malformed JSON, empty body, framework validation: the client's input is invalid.
      return sendError(request, reply, 400, 'VALIDATION_ERROR', 'Request body is invalid');
    }
  }
  request.log.error(safeErrorFields(error), 'unhandled error');
  return sendError(request, reply, 500, 'INTERNAL_ERROR', 'Internal server error');
}

// The default 404 echoes the method, path and query string back to the client.
export function envelopeNotFoundHandler(
  request: FastifyRequest,
  reply: FastifyReply,
): FastifyReply {
  return sendError(request, reply, 404, 'NOT_FOUND', 'Route not found');
}
