export interface SuggestionRequest {
  occasion: string;
  relationship: string;
}

export interface SuggestionsResponse {
  suggestions: string[];
  fallback: boolean;
}

export interface ApiErrorPayload {
  error: {
    code: string;
    message: string;
  };
}
