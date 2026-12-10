import { useCallback, useRef, useState } from 'react';
import { ApiError, requestSuggestions } from '@/lib/api';
import type { SuggestionRequest } from '@/lib/types';

export type SuggestionState =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'success'; suggestions: string[]; fallback: boolean }
  | { status: 'error'; message: string };

const REQUEST_TIMEOUT_MS = 20_000;

export function useSuggestions() {
  const [state, setState] = useState<SuggestionState>({ status: 'idle' });
  const requestId = useRef(0);

  const submit = useCallback(async (input: SuggestionRequest) => {
    const currentId = ++requestId.current;
    setState({ status: 'loading' });

    try {
      const result = await requestSuggestions(input, AbortSignal.timeout(REQUEST_TIMEOUT_MS));

      if (currentId !== requestId.current) return;

      setState({
        status: 'success',
        suggestions: result.suggestions,
        fallback: result.fallback,
      });
    } catch (error) {
      if (currentId !== requestId.current) return;

      setState({
        status: 'error',
        message:
          error instanceof ApiError
            ? error.message
            : 'Algo deu errado ao gerar as sugestões. Tente novamente.',
      });
    }
  }, []);

  return { state, submit };
}
