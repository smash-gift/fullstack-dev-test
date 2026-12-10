import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import Home from "./page";

const texts = [
  "Happy birthday! Wishing you a year full of laughter and good friends.",
  "Another year older, still the best company. Have a fantastic birthday!",
  "Cheers to you on your birthday. May this year bring everything you hope for.",
];
const suggestions = texts.map((text, index) => ({ id: `id${index + 1}`, text }));
const SUBMIT = "Suggest messages for my card";

function renderPage() {
  return render(
    <QueryClientProvider client={new QueryClient()}>
      <Home />
    </QueryClientProvider>,
  );
}

function stubSuggestions() {
  // A new Response per call: a body can only be read once.
  const fetchMock = vi.fn<typeof fetch>().mockImplementation(
    async () =>
      new Response(JSON.stringify({ suggestions, source: "llm" }), {
        headers: { "content-type": "application/json" },
      }),
  );
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

function card() {
  return screen.getByRole("figure", { name: "Your card" });
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("Home page: card design and personalization", () => {
  it("picks the design from a typed occasion, or uses the person's own words", async () => {
    const user = userEvent.setup();
    renderPage();

    await user.click(screen.getAllByRole("button", { name: "Other" })[0]);
    await user.type(screen.getByLabelText("Other occasion"), "Xmas dinner");
    expect(within(card()).getByRole("heading", { name: "Merry Christmas" })).toBeInTheDocument();

    await user.clear(screen.getByLabelText("Other occasion"));
    await user.type(screen.getByLabelText("Other occasion"), "retirement party");
    expect(within(card()).getByRole("heading", { name: "Retirement Party" })).toBeInTheDocument();
  });

  it("warns that a typed occasion or relationship is shared with the AI writer", async () => {
    const user = userEvent.setup();
    renderPage();

    await user.click(screen.getAllByRole("button", { name: "Other" })[1]);
    expect(screen.getByLabelText("Other relationship")).toHaveAccessibleDescription(
      /shared with our AI writer/,
    );
  });

  it("writes the names on the card without sending them to the server", async () => {
    const user = userEvent.setup();
    const fetchMock = stubSuggestions();
    renderPage();

    await user.click(screen.getByRole("button", { name: "Birthday" }));
    await user.click(screen.getByRole("button", { name: "Friend" }));
    await user.click(screen.getByRole("button", { name: /Personalize/ }));
    await user.type(screen.getByLabelText("To"), "Ana");
    await user.type(screen.getByLabelText("From"), "João");
    await user.click(screen.getByRole("button", { name: SUBMIT }));

    expect(await within(card()).findByText(texts[0])).toBeInTheDocument();
    expect(within(card()).getByText("Dear Ana,")).toBeInTheDocument();
    expect(within(card()).getByText(/With love,\s*João/)).toBeInTheDocument();
    const body = fetchMock.mock.calls[0]?.[1]?.body;
    if (typeof body !== "string") throw new Error("Expected a JSON string body");
    expect(body).toContain('"occasion":"Birthday"');
    expect(body).not.toMatch(/Ana|João/);
  });

  it("signs the card with the chosen sign-off, with a comma only before a name", async () => {
    const user = userEvent.setup();
    renderPage();

    expect(within(card()).getByText("With love")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /Personalize/ }));
    await user.type(screen.getByLabelText("Sign-off"), "Cheers");
    expect(within(card()).getByText("Cheers")).toBeInTheDocument();
    await user.type(screen.getByLabelText("From"), "João");
    expect(within(card()).getByText(/Cheers,\s*João/)).toBeInTheDocument();
  });

  it("hides the suggestions once another occasion or relationship is picked", async () => {
    const user = userEvent.setup();
    stubSuggestions();
    renderPage();

    await user.click(screen.getByRole("button", { name: "Birthday" }));
    await user.click(screen.getByRole("button", { name: "Friend" }));
    await user.click(screen.getByRole("button", { name: SUBMIT }));
    expect(await within(card()).findByText(texts[0])).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Christmas" }));
    expect(screen.queryByRole("radio", { name: texts[0] })).not.toBeInTheDocument();
    expect(within(card()).queryByText(texts[0])).not.toBeInTheDocument();

    // Back to the pair they were asked for, they show again.
    await user.click(screen.getByRole("button", { name: "Birthday" }));
    expect(screen.getByRole("radio", { name: texts[0] })).toBeInTheDocument();
  });

  it("keeps each pair's suggestions when the person comes back to it", async () => {
    const user = userEvent.setup();
    const fetchMock = stubSuggestions();
    renderPage();

    await user.click(screen.getByRole("button", { name: "Christmas" }));
    await user.click(screen.getByRole("button", { name: "Friend" }));
    await user.click(screen.getByRole("button", { name: SUBMIT }));
    expect(await screen.findByRole("radio", { name: texts[0] })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Colleague" }));
    await user.click(screen.getByRole("button", { name: SUBMIT }));
    expect(await screen.findByRole("radio", { name: texts[0] })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Friend" }));
    expect(screen.getByRole("radio", { name: texts[0] })).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});
