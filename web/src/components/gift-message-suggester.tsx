"use client";

import { useState } from "react";

import { SuggestionForm } from "@/components/suggestion-form";
import { SuggestionResults, SuggestionResultsLoading } from "@/components/suggestion-results";
import { useSuggestions } from "@/hooks/use-suggestions";
import type { SuggestionsRequest } from "@/lib/suggestions";

export function GiftMessageSuggester() {
  const [request, setRequest] = useState<SuggestionsRequest | null>(null);
  const suggestions = useSuggestions(request);

  return (
    <div className="flex flex-col gap-8">
      <SuggestionForm isLoading={suggestions.isFetching} onSubmit={setRequest} />
      {suggestions.isFetching && <SuggestionResultsLoading />}
      {!suggestions.isFetching && suggestions.data && (
        <SuggestionResults
          suggestions={suggestions.data.suggestions}
          source={suggestions.data.source}
        />
      )}
    </div>
  );
}
