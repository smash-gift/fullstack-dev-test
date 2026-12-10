"use client";

import { useQuery } from "@tanstack/react-query";
import { useState } from "react";

import { fetchSuggestions } from "@/lib/api-client";
import { MAX_SEEN, type SuggestionsRequest } from "@/lib/suggestions";

type Pair = Pick<SuggestionsRequest, "occasion" | "relationship">;

/**
 * Suggestions for the last submitted request. The backend already retries and falls back,
 * so the client never retries on its own; submitting the same request after an error does.
 *
 * Asking again for the same pair sends the ids already shown, so the answer brings messages
 * the person has not seen. Choosing another pair starts over.
 */
export function useSuggestions() {
  const [request, setRequest] = useState<SuggestionsRequest | null>(null);

  const query = useQuery({
    queryKey: ["suggestions", request],
    queryFn: ({ signal }) => fetchSuggestions(request!, signal),
    enabled: request !== null,
    retry: false,
    // An answer never goes stale on its own: new messages come only when the person asks.
    staleTime: Infinity,
  });

  function submit(next: Pair) {
    const samePair =
      request?.occasion === next.occasion && request.relationship === next.relationship;
    if (!samePair) {
      setRequest({ ...next, seen: [] });
    } else if (query.isError) {
      void query.refetch();
    } else if (query.data) {
      const shown = query.data.suggestions.map((suggestion) => suggestion.id);
      const seen = [...new Set([...request.seen, ...shown])].slice(-MAX_SEEN);
      setRequest({ ...next, seen });
    }
  }

  /** New messages for the current pair. */
  function showDifferent() {
    if (request) submit(request);
  }

  return { query, submit, showDifferent };
}
