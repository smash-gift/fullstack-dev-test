import type { SuggestionsResponse } from "./suggestions-api";

export type SuggestionHistoryEntry = SuggestionsResponse & {
  id: string;
  occasion: string;
  relationship: string;
  createdAt: string;
};

const storageKey = "mensageria:suggestion-history:v1";
const maxEntries = 20;

export function readSuggestionHistory(): SuggestionHistoryEntry[] {
  try {
    const stored: unknown = JSON.parse(window.localStorage.getItem(storageKey) || "[]");
    if (!Array.isArray(stored)) return [];
    return stored.filter((entry): entry is SuggestionHistoryEntry =>
      typeof entry === "object" && entry !== null &&
      typeof entry.id === "string" &&
      typeof entry.occasion === "string" &&
      typeof entry.relationship === "string" &&
      typeof entry.createdAt === "string" &&
      !Number.isNaN(Date.parse(entry.createdAt)) &&
      (entry.source === "llm" || entry.source === "fallback") &&
      Array.isArray(entry.suggestions) &&
      entry.suggestions.length >= 2 && entry.suggestions.length <= 3 &&
      entry.suggestions.every((message: unknown) => typeof message === "string" && message.trim().length > 0),
    ).slice(0, maxEntries);
  } catch {
    return [];
  }
}

export function saveSuggestionHistory(entries: SuggestionHistoryEntry[]): void {
  try {
    window.localStorage.setItem(storageKey, JSON.stringify(entries.slice(0, maxEntries)));
  } catch {
    // The current session still works when browser storage is unavailable.
  }
}

export function addSuggestionHistoryEntry(
  entries: SuggestionHistoryEntry[],
  occasion: string,
  relationship: string,
  result: SuggestionsResponse,
): SuggestionHistoryEntry[] {
  return [{
    id: `${Date.now()}-${Math.random().toString(36).slice(2)}`,
    occasion,
    relationship,
    createdAt: new Date().toISOString(),
    suggestions: [...result.suggestions],
    source: result.source,
  }, ...entries].slice(0, maxEntries);
}
