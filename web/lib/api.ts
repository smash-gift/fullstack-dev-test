import type { SuggestionRequest, SuggestionsResponse } from './types';

export class ApiError extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

interface ErrorBody {
  error?: {
    code?: string;
    message?: string;
  };
}

/**
 * The API speaks a technical contract (codes + English messages).
 * The UI is responsible for the wording the user sees, in pt-BR.
 */
const ERROR_MESSAGES: Record<string, string> = {
  INVALID_INPUT: 'Confira a ocasião e o relacionamento e tente de novo.',
  INVALID_JSON: 'Não foi possível ler a solicitação. Tente novamente.',
  PAYLOAD_TOO_LARGE: 'O texto enviado é longo demais. Reduza e tente de novo.',
  RATE_LIMITED: 'Muitas tentativas em pouco tempo. Aguarde alguns segundos e tente de novo.',
  BACKEND_TIMEOUT: 'O serviço de sugestões demorou demais para responder. Tente de novo.',
  BACKEND_UNAVAILABLE: 'O serviço de sugestões está indisponível. Tente de novo em instantes.',
  INTERNAL: 'Algo deu errado ao gerar as sugestões. Tente novamente.',
};

const GENERIC_ERROR_MESSAGE = 'Não foi possível gerar as sugestões agora. Tente novamente.';

/**
 * Browser-side API client: the single place the UI uses to reach the backend
 * (through the Next.js Route Handler at /api/suggestions).
 */
export async function requestSuggestions(
  input: SuggestionRequest,
  signal?: AbortSignal,
): Promise<SuggestionsResponse> {
  let response: Response;

  try {
    response = await fetch('/api/suggestions', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(input),
      signal,
    });
  } catch (error) {
    const name = (error as { name?: unknown } | null)?.name;

    if (name === 'TimeoutError' || name === 'AbortError') {
      throw new ApiError('TIMEOUT', 'A geração demorou demais. Tente novamente.');
    }

    throw new ApiError('NETWORK', 'Não foi possível conectar. Verifique sua internet e tente de novo.');
  }

  const body: unknown = await response.json().catch(() => null);

  if (!response.ok) {
    const errorBody = body as ErrorBody | null;
    const code = errorBody?.error?.code ?? 'UNKNOWN';

    throw new ApiError(code, ERROR_MESSAGES[code] ?? GENERIC_ERROR_MESSAGE);
  }

  const data = body as SuggestionsResponse | null;

  if (!data || !Array.isArray(data.suggestions)) {
    throw new ApiError('INVALID_RESPONSE', 'A resposta veio em um formato inesperado. Tente novamente.');
  }

  return {
    suggestions: data.suggestions.filter((item): item is string => typeof item === 'string'),
    fallback: Boolean(data.fallback),
  };
}
