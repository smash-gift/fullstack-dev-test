/** Contract shared by the API client, the Route Handler and the UI. Mirrors the backend API. */
export type SuggestionsRequest = {
  occasion: string;
  relationship: string;
};

export type SuggestionsResponse = {
  suggestions: string[];
  source: "llm" | "fallback";
};

export const OCCASION_PRESETS = [
  "Birthday",
  "Wedding",
  "Thank you",
  "Graduation",
  "New baby",
  "Anniversary",
] as const;

export const RELATIONSHIP_PRESETS = [
  "Friend",
  "Colleague",
  "Parent",
  "Partner",
  "Sibling",
  "Grandparent",
] as const;
