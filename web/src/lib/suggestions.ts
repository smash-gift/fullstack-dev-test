/** Contract shared by the API client, the Route Handler and the UI. Mirrors the backend API. */
export type SuggestionsRequest = {
  occasion: string;
  relationship: string;
  /** Ids of messages already shown for this pair, so the answer brings new ones. */
  seen: string[];
};

export type Suggestion = {
  id: string;
  text: string;
};

/** `bank`: shared messages the AI wrote earlier; `fallback`: standard messages. */
export type SuggestionsResponse = {
  suggestions: Suggestion[];
  source: "bank" | "llm" | "fallback";
};

/** The backend accepts at most this many seen ids. */
export const MAX_SEEN = 100;

export const OCCASION_PRESETS = [
  "Birthday",
  "Wedding",
  "Thank you",
  "Graduation",
  "New baby",
  "Anniversary",
  "Christmas",
] as const;

export const RELATIONSHIP_PRESETS = [
  "Friend",
  "Colleague",
  "Parent",
  "Partner",
  "Sibling",
  "Grandparent",
] as const;
