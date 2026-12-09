import { useMutation } from '@tanstack/react-query';
import { postSuggestions } from '@/features/gift-message/api/gift-message-api';
import { GiftMessageApiError } from '@/features/gift-message/api/gift-message-api-error';
import type { SuggestionRequest } from '@/features/gift-message/model/contract';
import { getIdToken } from '@/infra/firebase/auth';

async function requestSuggestions(request: SuggestionRequest) {
  try {
    return await postSuggestions(request, await getIdToken());
  } catch (error) {
    // A token the API refuses gets one fresh token before the user sees an error.
    if (!(error instanceof GiftMessageApiError) || error.status !== 401) {
      throw error;
    }
    return postSuggestions(request, await getIdToken(true));
  }
}

export function useGiftSuggestionsMutation() {
  return useMutation({ mutationFn: requestSuggestions });
}
