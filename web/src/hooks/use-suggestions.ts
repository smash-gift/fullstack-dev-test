"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { fetchSuggestions, type ApiFailure } from "@/lib/suggestions/api-client";
import type { SuggestionRequest, SuggestionResponse } from "@/lib/suggestions/contract";

export type SuggestionsState =
  | { status: "idle" }
  | { status: "loading"; request: SuggestionRequest }
  | { status: "success"; request: SuggestionRequest; data: SuggestionResponse }
  | { status: "error"; request: SuggestionRequest; error: ApiFailure };

export function useSuggestions() {
  const [state, setState] = useState<SuggestionsState>({ status: "idle" });
  const inFlight = useRef<AbortController | null>(null);

  const request = useCallback(async (input: SuggestionRequest) => {
    inFlight.current?.abort();
    const controller = new AbortController();
    inFlight.current = controller;

    setState({ status: "loading", request: input });

    try {
      const result = await fetchSuggestions(input, controller.signal);
      if (controller.signal.aborted) return;
      setState(
        result.success
          ? { status: "success", request: input, data: result.data }
          : { status: "error", request: input, error: result.error },
      );
    } catch {
      if (controller.signal.aborted) return;
      setState({
        status: "error",
        request: input,
        error: { code: "INTERNAL_ERROR", message: "Something went wrong. Please try again." },
      });
    }
  }, []);

  const retry = useCallback(() => {
    if (state.status === "error") void request(state.request);
  }, [state, request]);

  useEffect(() => () => inFlight.current?.abort(), []);

  return { state, request, retry };
}
