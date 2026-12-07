export type SuggestionSource = "llm" | "fallback";

export type SuggestionsResponse = {
  suggestions: string[];
  source: SuggestionSource;
};

export type SuggestionInput = {
  occasion: string;
  relationship: string;
};

const baseUrl = (process.env.NEXT_PUBLIC_API_BASE_URL || "http://localhost:4000").replace(/\/$/, "");

export async function requestSuggestions(
  input: SuggestionInput,
  signal?: AbortSignal,
): Promise<SuggestionsResponse> {
  let response: Response;

  try {
    response = await fetch(`${baseUrl}/api/suggestions`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
      signal,
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") {
      throw new Error("A solicitação demorou demais. Tente novamente.");
    }
    throw new Error("Não foi possível conectar ao serviço. Confira se a API está em execução.");
  }

  if (!response.ok) {
    if (response.status === 400) {
      throw new Error("Confira a ocasião e a relação informadas e tente novamente.");
    }
    throw new Error("Não foi possível buscar sugestões agora. Tente novamente.");
  }

  let data: unknown;
  try {
    data = await response.json();
  } catch {
    throw new Error("O serviço retornou uma resposta inesperada. Tente novamente.");
  }

  if (!isSuggestionsResponse(data)) {
    throw new Error("O serviço retornou uma resposta inesperada. Tente novamente.");
  }

  return data;
}

function isSuggestionsResponse(value: unknown): value is SuggestionsResponse {
  if (!value || typeof value !== "object") return false;
  const result = value as Partial<SuggestionsResponse>;
  return (
    (result.source === "llm" || result.source === "fallback") &&
    Array.isArray(result.suggestions) &&
    result.suggestions.length >= 2 &&
    result.suggestions.length <= 3 &&
    result.suggestions.every((suggestion) => typeof suggestion === "string" && suggestion.trim().length > 0)
  );
}
