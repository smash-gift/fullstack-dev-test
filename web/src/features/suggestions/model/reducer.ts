import type { SuggestionAction, SuggestionState } from "./state";

export function suggestionReducer(
  state: SuggestionState,
  action: SuggestionAction,
): SuggestionState {
  if (action.type === "submitted") return { status: "loading", request: action.request };
  if (state.status !== "loading") return state;

  const { request } = state;
  if (action.type === "failed") return { status: "error", request, error: action.error };

  const { source, suggestions, category = "general" } = action.response;
  return source === "llm"
    ? { status: "success", request, suggestions }
    : { status: "fallback", request, suggestions, category };
}
