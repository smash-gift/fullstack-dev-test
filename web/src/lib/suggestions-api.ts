export type SuggestionSource = "llm" | "fallback";

export type SuggestionsResponse = {
  suggestions: string[];
  source: SuggestionSource;
};

export type SuggestionInput = {
  occasion: string;
  relationship: string;
};

export type SuggestionHistoryEntry = SuggestionInput & {
  id: string;
  message: string;
  source: SuggestionSource;
  createdAt: string;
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

export async function requestSuggestionHistory(): Promise<SuggestionHistoryEntry[]> {
  let response: Response;
  try {
    response = await fetch(`${baseUrl}/api/history`, { cache: "no-store" });
  } catch {
    throw new Error("Não foi possível conectar ao serviço para carregar o histórico.");
  }
  if (!response.ok) {
    throw new Error("Não foi possível carregar o histórico agora. Tente novamente.");
  }
  let data: unknown;
  try {
    data = await response.json();
  } catch {
    throw new Error("O serviço retornou um histórico inesperado.");
  }
  if (!data || typeof data !== "object" || !("history" in data) || !Array.isArray(data.history) ||
      !data.history.every(isHistoryEntry)) {
    throw new Error("O serviço retornou um histórico inesperado.");
  }
  return data.history;
}

function isHistoryEntry(value: unknown): value is SuggestionHistoryEntry {
  if (!value || typeof value !== "object") return false;
  const entry = value as Partial<SuggestionHistoryEntry>;
  return typeof entry.id === "string" &&
    typeof entry.occasion === "string" &&
    typeof entry.relationship === "string" &&
    typeof entry.createdAt === "string" &&
    !Number.isNaN(Date.parse(entry.createdAt)) &&
    typeof entry.message === "string" && entry.message.trim().length > 0 &&
    (entry.source === "llm" || entry.source === "fallback");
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
