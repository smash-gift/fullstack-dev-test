"use client";

import { useQuery } from "@tanstack/react-query";
import { useState } from "react";

import { fetchSuggestions } from "@/lib/api-client";
import { MAX_SEEN, type SuggestionsRequest } from "@/lib/suggestions";

type Pair = Pick<SuggestionsRequest, "occasion" | "relationship">;

function pairKey(pair: Pair): string {
  return JSON.stringify([pair.occasion, pair.relationship]);
}

/**
 * Suggestions for an occasion and a relationship. The backend already retries and falls back,
 * so the client never retries on its own; submitting the same request after an error does.
 *
 * Each pair keeps its own last request, and answers stay cached for the whole visit: going back
 * to a pair shows the messages it already had, without a new request. Asking again for the same
 * pair sends the ids already shown, so the answer brings messages the person has not seen.
 *
 * `current` is the pair on screen. Without it, the hook follows the last submitted pair.
 */
export function useSuggestions(current?: Pair) {
  const [requests, setRequests] = useState<Record<string, SuggestionsRequest>>({});
  const [lastKey, setLastKey] = useState<string | null>(null);
  const activeKey = current ? pairKey(current) : lastKey;
  const request = (activeKey && requests[activeKey]) || null;

  const query = useQuery({
    queryKey: ["suggestions", request],
    queryFn: ({ signal }) => fetchSuggestions(request!, signal),
    enabled: request !== null,
    retry: false,
    // An answer never goes stale or leaves the cache on its own: new messages come only when the
    // person asks, and a pair they come back to still has its messages.
    staleTime: Infinity,
    gcTime: Infinity,
  });

  function submit(next: Pair) {
    const key = pairKey(next);
    const existing = requests[key];
    setLastKey(key);
    if (!existing) {
      setRequests({ ...requests, [key]: { ...next, seen: [] } });
    } else if (key !== activeKey) {
      // Back to a pair asked for before: its cached answer shows again.
    } else if (query.isError) {
      void query.refetch();
    } else if (query.data) {
      const shown = query.data.suggestions.map((suggestion) => suggestion.id);
      const seen = [...new Set([...existing.seen, ...shown])].slice(-MAX_SEEN);
      setRequests({ ...requests, [key]: { ...next, seen } });
    }
  }

  /** New messages for the current pair. */
  function showDifferent() {
    if (request) submit(request);
  }

  return { query, submit, showDifferent, request };
}
