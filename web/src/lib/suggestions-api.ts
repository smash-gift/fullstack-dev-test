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
      throw new Error("A solicita\u00e7\u00e3o demorou demais. Tente novamente.");
    }
    throw new Error("N\u00e3o foi poss\u00edvel conectar ao servi\u00e7o. Confira se a API est\u00e1 em execu\u00e7\u00e3o.");
  }

  if (response.status === 429) {
    throw new Error("Muitas solicita\u00e7\u00f5es. Tente novamente em instantes.");
  }
  if (!response.ok) {
    if (response.status === 400) {
      throw new Error("Confira a ocasi\u00e3o e a rela\u00e7\u00e3o informadas e tente novamente.");
    }
    throw new Error("N\u00e3o foi poss\u00edvel buscar sugest\u00f5es agora. Tente novamente.");
  }

  let data: unknown;
  try {
    data = await response.json();
  } catch {
    throw new Error("O servi\u00e7o retornou uma resposta inesperada. Tente novamente.");
  }

  if (!isSuggestionsResponse(data)) {
    throw new Error("O servi\u00e7o retornou uma resposta inesperada. Tente novamente.");
  }

  return data;
}

export async function requestSuggestionHistory(): Promise<SuggestionHistoryEntry[]> {
  let response: Response;
  try {
    const token = process.env.NEXT_PUBLIC_HISTORY_TOKEN;
    response = await fetch(`${baseUrl}/api/history`, {
      cache: "no-store",
      headers: token ? { Authorization: `Bearer ${token}` } : undefined,
    });
  } catch {
    throw new Error("N\u00e3o foi poss\u00edvel conectar ao servi\u00e7o para carregar o hist\u00f3rico.");
  }
  if (response.status === 401) {
    throw new Error("Hist\u00f3rico indispon\u00edvel: acesso n\u00e3o autorizado.");
  }
  if (response.status === 429) {
    throw new Error("Muitas solicita\u00e7\u00f5es. Tente novamente em instantes.");
  }
  if (!response.ok) {
    throw new Error("N\u00e3o foi poss\u00edvel carregar o hist\u00f3rico agora. Tente novamente.");
  }
  let data: unknown;
  try {
    data = await response.json();
  } catch {
    throw new Error("O servi\u00e7o retornou um hist\u00f3rico inesperado.");
  }
  if (!data || typeof data !== "object" || !("history" in data) || !Array.isArray((data as { history: unknown }).history) ||
      !(data as { history: unknown[] }).history.every(isHistoryEntry)) {
    throw new Error("O servi\u00e7o retornou um hist\u00f3rico inesperado.");
  }
  return (data as { history: SuggestionHistoryEntry[] }).history;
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
