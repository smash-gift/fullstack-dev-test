"use client";

import { useSuggestions } from "@/hooks/use-suggestions";
import { SuggestionForm } from "./suggestion-form";
import { SuggestionResults } from "./suggestion-results";

export function MessageSuggester() {
  const { state, request, retry } = useSuggestions();

  const serverFieldErrors =
    state.status === "error" && state.error.code === "INVALID_INPUT" ? state.error.fields : undefined;

  return (
    <div className="flex flex-col gap-8">
      <SuggestionForm onSubmit={request} isLoading={state.status === "loading"} serverFieldErrors={serverFieldErrors} />
      <SuggestionResults state={state} onRetry={retry} />
    </div>
  );
}
