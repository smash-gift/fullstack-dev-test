export const SUGGESTION_TTL_MS = 60 * 60 * 1000;
const MAX_ITEMS = 100;

export type CachedSuggestions = [string, string, string];

type CacheEntry = {
  suggestions: CachedSuggestions;
  storedAt: number;
};

const store = new Map<string, CacheEntry>();

export function normalizeCachePart(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, " ");
}

export function suggestionCacheKey(input: {
  occasion: string;
  relationship: string;
  language: string;
}): string {
  return [input.occasion, input.relationship, input.language].map(normalizeCachePart).join("\n");
}

export function readSuggestionCache(key: string, now = Date.now()): CachedSuggestions | null {
  const entry = store.get(key);
  if (!entry) return null;
  if (now - entry.storedAt >= SUGGESTION_TTL_MS) {
    store.delete(key);
    return null;
  }
  return copySuggestions(entry.suggestions);
}

export function writeSuggestionCache(key: string, suggestions: CachedSuggestions, now = Date.now()): void {
  store.delete(key);
  store.set(key, { suggestions: copySuggestions(suggestions), storedAt: now });
  const expired: string[] = [];
  for (const [storedKey, entry] of store) {
    if (now - entry.storedAt >= SUGGESTION_TTL_MS) expired.push(storedKey);
  }
  for (const storedKey of expired) store.delete(storedKey);
  while (store.size > MAX_ITEMS) {
    const oldest = store.keys().next().value;
    if (oldest === undefined) return;
    store.delete(oldest);
  }
}

export function clearSuggestionCache(): void {
  store.clear();
}

function copySuggestions(suggestions: CachedSuggestions): CachedSuggestions {
  return [suggestions[0], suggestions[1], suggestions[2]];
}
