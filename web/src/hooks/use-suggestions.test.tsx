import "../test/dom";
import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useSuggestions } from "./use-suggestions";

const originalFetch = globalThis.fetch;
afterEach(() => {
  cleanup();
  globalThis.fetch = originalFetch;
});

function HookHarness() {
  const { state, history, historyStatus, historyError, generate, loadHistory } = useSuggestions();
  return (
    <div>
      <div data-testid="status">{state.status}</div>
      <div data-testid="message">{state.status === "error" ? state.message : state.status === "success" ? state.result.suggestions.join("|") : ""}</div>
      <div data-testid="history-status">{historyStatus}</div>
      <div data-testid="history-error">{historyError}</div>
      <div data-testid="history-count">{history.length}</div>
      <button onClick={() => void generate("Natal", "Amigo")}>generate</button>
      <button onClick={() => void loadHistory()}>history</button>
    </div>
  );
}

test("generate handles success and error", async () => {
  let mode: "ok" | "fail" = "ok";
  globalThis.fetch = async (input) => {
    const url = String(input);
    if (url.endsWith("/api/suggestions")) {
      if (mode === "fail") return new Response("{}", { status: 500 });
      return new Response(JSON.stringify({ suggestions: ["A", "B"], source: "llm" }), { status: 200, headers: { "Content-Type": "application/json" } });
    }
    return new Response(JSON.stringify({ history: [] }), { status: 200, headers: { "Content-Type": "application/json" } });
  };

  render(<HookHarness />);
  fireEvent.click(screen.getByText("generate"));
  await waitFor(() => assert.equal(screen.getByTestId("status").textContent, "success"));
  assert.equal(screen.getByTestId("message").textContent, "A|B");

  mode = "fail";
  fireEvent.click(screen.getByText("generate"));
  await waitFor(() => assert.equal(screen.getByTestId("status").textContent, "error"));
  assert.match(screen.getByTestId("message").textContent || "", /Não foi possível/);
});

test("loadHistory handles success and auth error", async () => {
  let status = 200;
  globalThis.fetch = async () => {
    if (status === 401) return new Response("{}", { status: 401, headers: { "Content-Type": "application/json" } });
    return new Response(JSON.stringify({ history: [{ id: "1", occasion: "Natal", relationship: "Amigo", message: "Oi", source: "llm", createdAt: "2026-01-01T00:00:00.000Z" }] }), { status: 200, headers: { "Content-Type": "application/json" } });
  };

  render(<HookHarness />);
  fireEvent.click(screen.getByText("history"));
  await waitFor(() => assert.equal(screen.getByTestId("history-status").textContent, "success"));
  assert.equal(screen.getByTestId("history-count").textContent, "1");

  status = 401;
  await act(async () => { fireEvent.click(screen.getByText("history")); });
  await waitFor(() => assert.equal(screen.getByTestId("history-status").textContent, "error"));
  assert.match(screen.getByTestId("history-error").textContent || "", /não autorizado/i);
});
