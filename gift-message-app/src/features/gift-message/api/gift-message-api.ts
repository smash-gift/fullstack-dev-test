import {
  type ApiErrorCode,
  apiErrorSchema,
  type SuggestionRequest,
  type SuggestionResponse,
  suggestionResponseSchema,
} from '@/features/gift-message/model/contract';
import { GiftMessageApiError } from './gift-message-api-error';

export async function postSuggestions(
  request: SuggestionRequest,
  idToken: string,
): Promise<SuggestionResponse> {
  const response = await fetch('/api/suggestions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
    },
    body: JSON.stringify(request),
  });
  const body: unknown = await response.json().catch(() => undefined);
  if (response.ok) return suggestionResponseSchema.parse(body);
  throw new GiftMessageApiError(
    response.status,
    errorCode(body),
    retryAfterSeconds(response),
  );
}

function errorCode(body: unknown): ApiErrorCode {
  const parsed = apiErrorSchema.safeParse(body);
  // A proxy or a crashed server can answer with a body that is not ours.
  return parsed.success ? parsed.data.error.code : 'INTERNAL_ERROR';
}

function retryAfterSeconds(response: Response): number | undefined {
  const seconds = Number(response.headers.get('Retry-After'));
  return Number.isFinite(seconds) && seconds > 0 ? seconds : undefined;
}
