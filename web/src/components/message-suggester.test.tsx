import "../test/dom";
import assert from "node:assert/strict";
import { afterEach, beforeEach, test } from "node:test";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MessageSuggester } from "./message-suggester";

const originalFetch = globalThis.fetch;
const originalClipboard = Object.getOwnPropertyDescriptor(globalThis.navigator, "clipboard");

beforeEach(() => {
  globalThis.fetch = async (input) => {
    const url = String(input);
    if (url.endsWith("/api/suggestions")) {
      return new Response(JSON.stringify({ suggestions: ["Msg 1", "Msg 2", "Msg 3"], source: "fallback" }), { status: 200, headers: { "Content-Type": "application/json" } });
    }
    if (url.endsWith("/api/history")) {
      return new Response(JSON.stringify({ history: [{ id: "1", occasion: "Natal", relationship: "Amigo", message: "Oi", source: "llm", createdAt: "2026-01-01T00:00:00.000Z" }] }), { status: 200, headers: { "Content-Type": "application/json" } });
    }
    return new Response("not found", { status: 404 });
  };
});

afterEach(() => {
  cleanup();
  globalThis.fetch = originalFetch;
  if (originalClipboard) Object.defineProperty(globalThis.navigator, "clipboard", originalClipboard);
});

test("renders initial state and generates suggestions", async () => {
  render(<MessageSuggester />);
  assert.ok(screen.getByRole("heading", { name: /A inspira/ }));

  fireEvent.click(screen.getByRole("button", { name: /Criar mensagens/ }));

  await waitFor(() => {
    assert.ok(screen.getByText("Msg 1"));
  });
  assert.ok(screen.getByText(/sugestões para o seu cartão/i));
  assert.ok(screen.getByText(/sugestões prontas/i));
});

test("shows error and retries", async () => {
  let calls = 0;
  globalThis.fetch = async (input) => {
    const url = String(input);
    if (url.endsWith("/api/suggestions")) {
      calls += 1;
      if (calls === 1) return new Response("{}", { status: 500 });
      return new Response(JSON.stringify({ suggestions: ["A", "B"], source: "llm" }), { status: 200, headers: { "Content-Type": "application/json" } });
    }
    return new Response(JSON.stringify({ history: [] }), { status: 200, headers: { "Content-Type": "application/json" } });
  };

  render(<MessageSuggester />);
  fireEvent.click(screen.getByRole("button", { name: /Criar mensagens/ }));
  await waitFor(() => assert.ok(screen.getByText(/Não deu certo desta vez/i)));
  fireEvent.click(screen.getByRole("button", { name: /Tentar novamente/i }));
  await waitFor(() => assert.ok(screen.getByText("A")));
});

test("loads history and copies a suggestion", async () => {
  const writes: string[] = [];
  Object.defineProperty(globalThis.navigator, "clipboard", { value: { writeText: async (text: string) => { writes.push(text); } }, configurable: true });

  render(<MessageSuggester />);
  fireEvent.click(screen.getByRole("button", { name: /Criar mensagens/ }));
  await waitFor(() => assert.ok(screen.getByText("Msg 1")));

  const copyButtons = screen.getAllByRole("button", { name: /Copiar mensagem/ });
  fireEvent.click(copyButtons[0]);
  await waitFor(() => assert.ok(screen.getByText("Copiada!")));
  assert.deepEqual(writes, ["Msg 1"]);

  fireEvent.click(screen.getByRole("button", { name: /Veja o que j/ }));
  await waitFor(() => assert.ok(screen.getByText("Oi")));
});
