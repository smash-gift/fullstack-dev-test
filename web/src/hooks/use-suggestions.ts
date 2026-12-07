"use client";

import { useEffect, useRef, useState } from "react";
import { requestSuggestions, type SuggestionsResponse } from "@/lib/suggestions-api";
import { addSuggestionHistoryEntry, readSuggestionHistory, saveSuggestionHistory, type SuggestionHistoryEntry } from "@/lib/suggestion-history";

type RequestState =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "success"; result: SuggestionsResponse }
  | { status: "error"; message: string };

export function useSuggestions() {
  const [state, setState] = useState<RequestState>({ status: "idle" });
  const [history, setHistory] = useState<SuggestionHistoryEntry[]>([]);
  const [historyLoaded, setHistoryLoaded] = useState(false);
  const controller = useRef<AbortController | null>(null);

  useEffect(() => () => controller.current?.abort(), []);
  useEffect(() => {
    setHistory(readSuggestionHistory());
    setHistoryLoaded(true);
  }, []);
  useEffect(() => {
    if (historyLoaded) saveSuggestionHistory(history);
  }, [history, historyLoaded]);

  async function generate(occasion: string, relationship: string) {
    controller.current?.abort();
    const nextController = new AbortController();
    controller.current = nextController;
    const timeout = window.setTimeout(() => nextController.abort(), 20000);
    setState({ status: "loading" });

    try {
      const result = await requestSuggestions({ occasion, relationship }, nextController.signal);
      if (controller.current === nextController) {
        setState({ status: "success", result });
        setHistory((current) => addSuggestionHistoryEntry(current, occasion, relationship, result));
      }
    } catch (error) {
      if (controller.current === nextController) {
        setState({
          status: "error",
          message: error instanceof Error ? error.message : "Algo deu errado. Tente novamente.",
        });
      }
    } finally {
      window.clearTimeout(timeout);
      if (controller.current === nextController) controller.current = null;
    }
  }

  return { state, history, generate };
}
