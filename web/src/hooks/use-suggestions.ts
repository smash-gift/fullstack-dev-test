"use client";

import { useQuery } from "@tanstack/react-query";
import { useState } from "react";

import { fetchSuggestions } from "@/lib/api-client";
import type { SuggestionsRequest } from "@/lib/suggestions";

const ONE_HOUR = 60 * 60 * 1000;

/**
 * Suggestions for the last submitted request. The backend already retries and falls back,
 * so the client never retries on its own; submitting the same request after an error does.
 */
export function useSuggestions() {
  const [request, setRequest] = useState<SuggestionsRequest | null>(null);

  const query = useQuery({
    queryKey: ["suggestions", request?.occasion, request?.relationship],
    queryFn: ({ signal }) => fetchSuggestions(request!, signal),
    enabled: request !== null,
    retry: false,
    staleTime: ONE_HOUR,
  });

  function submit(next: SuggestionsRequest) {
    const sameRequest =
      request?.occasion === next.occasion && request.relationship === next.relationship;
    if (sameRequest && query.isError) {
      void query.refetch();
    } else {
      setRequest(next);
    }
  }

  return { query, submit };
}
