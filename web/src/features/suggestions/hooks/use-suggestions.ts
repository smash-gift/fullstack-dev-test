import type { SuggestionRequest } from "@gift/contracts";
import { useCallback, useEffect, useReducer, useRef } from "react";
import { requestSuggestions } from "@/lib/api/suggestions-client";
import { suggestionReducer } from "../model/reducer";
import type { SuggestionError } from "../model/state";

export function useSuggestions() {
  const [state, dispatch] = useReducer(suggestionReducer, { status: "idle" });
  const inFlight = useRef<AbortController | null>(null);

  useEffect(() => () => inFlight.current?.abort(), []);

  /** Resolves with the error, if the request that is still current failed. */
  const submit = useCallback(
    async (request: SuggestionRequest): Promise<SuggestionError | undefined> => {
      inFlight.current?.abort();
      const controller = new AbortController();
      inFlight.current = controller;
      dispatch({ type: "submitted", request });

      const result = await requestSuggestions(request, { signal: controller.signal });
      // A newer request owns the screen now.
      if (result.kind === "aborted" || controller.signal.aborted) return undefined;

      if (result.kind === "success") {
        dispatch({ type: "succeeded", response: result.response });
        return undefined;
      }
      dispatch({ type: "failed", error: result.error });
      return result.error;
    },
    [],
  );

  return { state, submit };
}
