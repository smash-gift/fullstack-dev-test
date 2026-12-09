import { suggestionRequestSchema } from '@/features/gift-message/model/contract';
import { callSuggestionsApi } from '@/infra/http/suggestions-client';
import { errorResponse, replyResponse } from './responses';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const BEARER = /^Bearer\s+\S+$/i;

export async function POST(request: Request): Promise<Response> {
  const requestId = crypto.randomUUID();
  const authorization = bearerAuthorization(request);
  if (!authorization) return errorResponse('unauthenticated', requestId);
  const input = suggestionRequestSchema.safeParse(await readJson(request));
  if (!input.success) return errorResponse('invalidInput', requestId);
  const reply = await callSuggestionsApi(input.data, {
    authorization,
    requestId,
  });
  return reply
    ? replyResponse(reply, requestId)
    : errorResponse('unavailable', requestId);
}

function bearerAuthorization(request: Request): string | undefined {
  const header = request.headers.get('Authorization');
  return header && BEARER.test(header) ? header : undefined;
}

// A body that is not JSON fails the schema like any other invalid body.
function readJson(request: Request): Promise<unknown> {
  return request.json().catch(() => undefined);
}
