import {
  type ApiErrorCode,
  apiErrorSchema,
  suggestionResponseSchema,
} from '@/features/gift-message/model/contract';
import type { SuggestionsApiReply } from '@/infra/http/suggestions-client';
import { logError } from '@/infra/logging/server-logger';

const ERRORS = {
  unauthenticated: {
    status: 401,
    code: 'UNAUTHENTICATED',
    message: 'A valid ID token is required.',
  },
  invalidInput: {
    status: 400,
    code: 'INVALID_INPUT',
    message: 'Invalid request.',
  },
  unavailable: {
    status: 502,
    code: 'INTERNAL_ERROR',
    message: 'The service is unavailable. Try again later.',
  },
} satisfies Record<
  string,
  { status: number; code: ApiErrorCode; message: string }
>;

// The API's error statuses in the spec's error contract.
const ERROR_STATUSES = new Set([400, 401, 429, 500]);

export function errorResponse(
  kind: keyof typeof ERRORS,
  requestId: string,
): Response {
  const { status, code, message } = ERRORS[kind];
  return Response.json(
    { error: { code, message }, requestId },
    { status, headers: { 'x-request-id': requestId } },
  );
}

// Only answers that follow the contract reach the browser: anything else (an
// emulator error page, say) becomes a 502.
export function replyResponse(
  reply: SuggestionsApiReply,
  requestId: string,
): Response {
  if (!followsContract(reply)) {
    logError('suggestions API answered outside the contract', {
      requestId,
      status: reply.status,
    });
    return errorResponse('unavailable', requestId);
  }
  const headers = new Headers({ 'x-request-id': requestId });
  if (reply.retryAfter) headers.set('Retry-After', reply.retryAfter);
  return Response.json(reply.body, { status: reply.status, headers });
}

function followsContract({ status, body }: SuggestionsApiReply): boolean {
  if (status === 200) return suggestionResponseSchema.safeParse(body).success;
  return ERROR_STATUSES.has(status) && apiErrorSchema.safeParse(body).success;
}
