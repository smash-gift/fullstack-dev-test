"use client";

import { useEffect, useRef, useState } from "react";
import { requestSuggestionHistory, requestSuggestions, type SuggestionHistoryEntry, type SuggestionsResponse } from "@/lib/suggestions-api";

type RequestState =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "success"; result: SuggestionsResponse }
  | { status: "error"; message: string };

export function useSuggestions() {
  const [state, setState] = useState<RequestState>({ status: "idle" });
  const [history, setHistory] = useState<SuggestionHistoryEntry[]>([]);
  const [historyStatus, setHistoryStatus] = useState<"idle" | "loading" | "success" | "error">("idle");
  const [historyError, setHistoryError] = useState("");
  const controller = useRef<AbortController | null>(null);

  useEffect(() => () => controller.current?.abort(), []);

  async function loadHistory() {
    setHistoryStatus("loading");
    try {
      setHistory(await requestSuggestionHistory());
      setHistoryStatus("success");
      setHistoryError("");
    } catch (error) {
      setHistoryStatus("error");
      setHistoryError(error instanceof Error ? error.message : "Não foi possível carregar o histórico.");
    }
  }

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

  return { state, history, historyStatus, historyError, loadHistory, generate };
}
