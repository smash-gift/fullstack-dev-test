import { httpsCallable } from "firebase/functions";
import { clientFunctions } from "@/lib/firebase";
import type { LanguageId, OccasionId, RelationshipId } from "@/lib/options";

export type SuggestRequest = {
  occasion: OccasionId;
  relationship: RelationshipId;
  language: LanguageId;
};

export type SuggestResponse = {
  suggestions: [string, string, string];
  source: "llm" | "fallback";
};

export async function requestSuggestions(input: SuggestRequest): Promise<SuggestResponse> {
  const callable = httpsCallable<SuggestRequest, SuggestResponse>(clientFunctions(), "suggestMessages");
  const result = await callable(input);
  const data = result.data;
  if (
    !data ||
    (data.source !== "llm" && data.source !== "fallback") ||
    !Array.isArray(data.suggestions) ||
    data.suggestions.length !== 3 ||
    data.suggestions.some((line) => typeof line !== "string")
  ) {
    throw new Error("unexpected suggestion response");
  }
  return {
    suggestions: [data.suggestions[0], data.suggestions[1], data.suggestions[2]],
    source: data.source,
  };
}
