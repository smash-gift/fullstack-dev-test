"use client";

import { SuggestionError } from "@/components/suggestion-error";
import { SuggestionForm } from "@/components/suggestion-form";
import { SuggestionResults, SuggestionResultsLoading } from "@/components/suggestion-results";
import { useSuggestions } from "@/hooks/use-suggestions";

export function GiftMessageSuggester() {
  const { query, submit } = useSuggestions();

  return (
    <div className="flex flex-col gap-8">
      <SuggestionForm isLoading={query.isFetching} onSubmit={submit} />
      {query.isFetching && <SuggestionResultsLoading />}
      {!query.isFetching && query.error && <SuggestionError error={query.error} />}
      {!query.isFetching && query.data && (
        <SuggestionResults suggestions={query.data.suggestions} source={query.data.source} />
      )}
    </div>
  );
}
