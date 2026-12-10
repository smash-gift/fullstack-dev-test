export interface SuggestionRequest {
  occasion: string;
  relationship: string;
}

export interface SuggestionsResponse {
  suggestions: string[];
  /**
   * True when the messages came from the deterministic fallback instead of the LLM,
   * so the UI can tell the user the suggestions are generic.
   */
  fallback: boolean;
}

export interface ApiErrorResponse {
  error: {
    code: string;
    message: string;
  };
}
