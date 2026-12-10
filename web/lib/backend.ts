import type { SuggestionRequest, SuggestionsResponse } from './types';

export class BackendError extends Error {
  constructor(
    readonly code: string,
    readonly status: number,
    message: string,
    readonly retryAfter?: string,
  ) {
    super(message);
    this.name = 'BackendError';
  }
}

const BACKEND_URL = (process.env.API_BASE_URL?.trim() || 'http://localhost:3001').replace(/\/+$/, '');

/**
 * Server-side only: talks to the backend from the Next.js Route Handler.
 * The backend URL never reaches the browser, which also means no CORS setup
 * is required for the main flow.
 */
export async function requestSuggestions(input: unknown): Promise<SuggestionsResponse> {
  let response: Response;

  try {
    response = await fetch(`${BACKEND_URL}/api/suggestions`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(input),
      signal: AbortSignal.timeout(15_000),
      cache: 'no-store',
    });
  } catch (error) {
    const name = (error as { name?: unknown } | null)?.name;
    const timedOut = name === 'TimeoutError' || name === 'AbortError';
    throw new BackendError(
      timedOut ? 'BACKEND_TIMEOUT' : 'BACKEND_UNAVAILABLE',
      502,
      timedOut
        ? 'O serviço de sugestões demorou demais para responder.'
        : 'Não foi possível falar com o serviço de sugestões.',
    );
  }

  const payload: unknown = await response.json().catch(() => null);

  if (!response.ok) {
    const errorPayload = payload as { error?: { code?: string; message?: string } } | null;
    throw new BackendError(
      errorPayload?.error?.code ?? 'UPSTREAM_ERROR',
      response.status,
      errorPayload?.error?.message ?? 'O serviço de sugestões respondeu com erro.',
      response.headers.get('retry-after') ?? undefined,
    );
  }

  if (
    typeof payload !== 'object' ||
    payload === null ||
    !Array.isArray((payload as SuggestionsResponse).suggestions)
  ) {
    throw new BackendError('INVALID_RESPONSE', 502, 'O serviço de sugestões respondeu em formato inesperado.');
  }

  const data = payload as SuggestionsResponse;
  const suggestions = data.suggestions.filter(
    (item): item is string => typeof item === 'string' && item.trim().length > 0,
  );

  // Defesa em profundidade: o backend já garante 2-3, mas o proxy não deve
  // repassar ao browser algo fora do contrato.
  if (suggestions.length < 2) {
    throw new BackendError(
      'INVALID_RESPONSE',
      502,
      'O serviço de sugestões respondeu com menos mensagens do que o esperado.',
    );
  }

  return {
    suggestions: suggestions.slice(0, 3),
    fallback: Boolean(data.fallback),
  };
}
