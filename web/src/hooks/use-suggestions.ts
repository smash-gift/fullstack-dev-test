"use client";

import { useQuery } from "@tanstack/react-query";

import { fetchSuggestions } from "@/lib/api-client";
import type { SuggestionsRequest } from "@/lib/suggestions";

const ONE_HOUR = 60 * 60 * 1000;

/**
 * Suggestions for the last submitted request. `null` means nothing submitted yet.
 * The backend already retries and falls back, so the client never retries.
 */
export function useSuggestions(request: SuggestionsRequest | null) {
  return useQuery({
    queryKey: ["suggestions", request?.occasion, request?.relationship],
    queryFn: ({ signal }) => fetchSuggestions(request!, signal),
    enabled: request !== null,
    retry: false,
    staleTime: ONE_HOUR,
  });
}
