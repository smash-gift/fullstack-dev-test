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

function renderPage() {
  const queryClient = new QueryClient();
  return render(
    <QueryClientProvider client={queryClient}>
      <Home />
    </QueryClientProvider>,
  );
}

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((r) => {
    resolve = r;
  });
  return { promise, resolve };
}

const SUBMIT = "Suggest messages for my card";

async function submitBirthdayFriend(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole("button", { name: "Birthday" }));
  await user.click(screen.getByRole("button", { name: "Friend" }));
  await user.click(screen.getByRole("button", { name: SUBMIT }));
}

function stubSuggestions(source: "llm" | "fallback" = "llm") {
  const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(jsonResponse({ suggestions, source }));
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

/** The JSON body of the n-th request the page sent. */
function sentBody(fetchMock: ReturnType<typeof vi.fn<typeof fetch>>, call: number): unknown {
  const body = fetchMock.mock.calls[call]?.[1]?.body;
  if (typeof body !== "string") throw new Error("Expected a JSON string body");
  return JSON.parse(body);
}

function cardPreview() {
  return screen.getByRole("region", { name: "Card preview" });
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("Home page", () => {
  it("disables the submit button until both fields are filled", async () => {
    const user = userEvent.setup();
    renderPage();
    const submit = screen.getByRole("button", { name: SUBMIT });

    expect(submit).toBeDisabled();
    await user.click(screen.getByRole("button", { name: "Birthday" }));
    expect(submit).toBeDisabled();
    await user.click(screen.getByRole("button", { name: "Friend" }));
    expect(submit).toBeEnabled();
  });

  it("shows the text field only after choosing Other", async () => {
    const user = userEvent.setup();
    renderPage();

    expect(screen.queryByLabelText("Other occasion")).not.toBeInTheDocument();
    await user.click(
      within(screen.getByRole("group", { name: "Occasion" })).getByRole("button", {
        name: "Other",
      }),
    );
    expect(screen.getByLabelText("Other occasion")).toHaveFocus();

    await user.click(screen.getByRole("button", { name: "Wedding" }));
    expect(screen.queryByLabelText("Other occasion")).not.toBeInTheDocument();
  });

  it("styles the card after the occasion as it is chosen or typed", async () => {
    const user = userEvent.setup();
    renderPage();

    expect(within(cardPreview()).getByText("With Best Wishes")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Birthday" }));
    expect(within(cardPreview()).getByText("Happy Birthday!")).toBeInTheDocument();

    await user.click(
      within(screen.getByRole("group", { name: "Occasion" })).getByRole("button", {
        name: "Other",
      }),
    );
    await user.type(screen.getByLabelText("Other occasion"), "retirement party");
    expect(within(cardPreview()).getByText("Retirement Party")).toBeInTheDocument();
  });

  it("shows a loading state, then three messages to choose from for Birthday + Friend", async () => {
    const response = deferred<Response>();
    const fetchMock = vi.fn<typeof fetch>().mockReturnValue(response.promise);
    vi.stubGlobal("fetch", fetchMock);
    const user = userEvent.setup();
    renderPage();

    await submitBirthdayFriend(user);

    expect(screen.getByRole("status", { name: "Writing your message" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Suggesting messages…" })).toBeDisabled();

    response.resolve(jsonResponse({ suggestions, source: "llm" }));

    const choices = await screen.findByRole("group", { name: "Pick a message" });
    expect(within(choices).getAllByRole("radio")).toHaveLength(4);
    expect(within(choices).getByRole("radio", { name: texts[0] })).toBeChecked();
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/suggestions",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({ occasion: "Birthday", relationship: "Friend", seen: [] }),
      }),
    );
  });

  it("writes the chosen message on the back of the card", async () => {
    stubSuggestions();
    const user = userEvent.setup();
    renderPage();

    await submitBirthdayFriend(user);
    const choices = await screen.findByRole("group", { name: "Pick a message" });
    expect(within(cardPreview()).getAllByText(texts[0]).length).toBeGreaterThan(0);

    await user.click(within(choices).getByRole("radio", { name: texts[2] }));

    const card = cardPreview();
    expect(within(card).getByText("Dear friend,")).toBeInTheDocument();
    expect(within(card).getByText(texts[2])).toBeInTheDocument();
    expect(
      within(card).getByRole("button", { name: "Show the front of the card" }),
    ).toBeInTheDocument();
  });

  it("lets the person write their own message on the card", async () => {
    stubSuggestions();
    const user = userEvent.setup();
    renderPage();

    await submitBirthdayFriend(user);
    const choices = await screen.findByRole("group", { name: "Pick a message" });
    expect(within(choices).getAllByRole("radio")).toHaveLength(4);

    await user.click(within(choices).getByRole("radio", { name: "Write my own message" }));
    const textarea = screen.getByLabelText("Your message");
    expect(textarea).toHaveFocus();
    expect(textarea).toHaveAttribute("maxLength", "200");
    await user.type(textarea, "See you at the party, Ana!");

    expect(
      within(cardPreview()).getByText("See you at the party, Ana!", { selector: "p" }),
    ).toBeInTheDocument();
  });

  it("turns the card to the front when the occasion changes", async () => {
    stubSuggestions();
    const user = userEvent.setup();
    renderPage();

    await submitBirthdayFriend(user);
    await screen.findByRole("group", { name: "Pick a message" });
    expect(screen.getByRole("button", { name: "Show the front of the card" })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Wedding" }));
    expect(
      screen.getByRole("button", { name: "Show the message side of the card" }),
    ).toBeInTheDocument();
  });

  it("sends typed free-text values, trimmed", async () => {
    const fetchMock = stubSuggestions();
    const user = userEvent.setup();
    renderPage();

    await user.click(
      within(screen.getByRole("group", { name: "Occasion" })).getByRole("button", {
        name: "Other",
      }),
    );
    await user.type(screen.getByLabelText("Other occasion"), "  Retirement ");
    await user.click(
      within(screen.getByRole("group", { name: "Relationship" })).getByRole("button", {
        name: "Other",
      }),
    );
    await user.type(screen.getByLabelText("Other relationship"), "Mentor");
    await user.click(screen.getByRole("button", { name: SUBMIT }));

    await screen.findByRole("group", { name: "Pick a message" });
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/suggestions",
      expect.objectContaining({
        body: JSON.stringify({ occasion: "Retirement", relationship: "Mentor", seen: [] }),
      }),
    );
  });

  it("tells the person when the suggestions are standard ones", async () => {
    stubSuggestions("fallback");
    const user = userEvent.setup();
    renderPage();

    await submitBirthdayFriend(user);

    const choices = await screen.findByRole("group", { name: "Pick a message" });
    expect(within(choices).getByText(/AI writer is unavailable/)).toBeInTheDocument();
    expect(within(choices).getAllByRole("radio")).toHaveLength(4);
  });

  it("shows no notice for AI-generated suggestions", async () => {
    stubSuggestions();
    const user = userEvent.setup();
    renderPage();

    await submitBirthdayFriend(user);

    await screen.findByRole("group", { name: "Pick a message" });
    expect(screen.queryByText(/AI writer is unavailable/)).not.toBeInTheDocument();
  });

  it("explains an input problem with the message from the API", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>().mockResolvedValue(
        jsonResponse(
          {
            error: {
              code: "INVALID_INPUT",
              message: "Occasion can only contain letters, spaces and basic punctuation.",
            },
          },
          400,
        ),
      ),
    );
    const user = userEvent.setup();
    renderPage();

    await submitBirthdayFriend(user);

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Please check your input");
    expect(alert).toHaveTextContent(
      "Occasion can only contain letters, spaces and basic punctuation.",
    );
  });

  it.each([
    [
      "a server error",
      () =>
        Promise.resolve(
          jsonResponse({ error: { code: "INTERNAL_ERROR", message: "stack trace here" } }, 502),
        ),
    ],
    ["a network failure", () => Promise.reject(new TypeError("Failed to fetch"))],
  ])("shows a generic message on %s", async (_, reply) => {
    vi.stubGlobal("fetch", vi.fn<typeof fetch>().mockImplementation(reply));
    const user = userEvent.setup();
    renderPage();

    await submitBirthdayFriend(user);

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("We couldn't get suggestions");
    expect(alert).toHaveTextContent("Something went wrong. Please try again.");
    expect(alert).not.toHaveTextContent("stack trace");
  });

  it("tries again when the same request is submitted after an error", async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockRejectedValueOnce(new TypeError("Failed to fetch"))
      .mockResolvedValueOnce(jsonResponse({ suggestions, source: "llm" }));
    vi.stubGlobal("fetch", fetchMock);
    const user = userEvent.setup();
    renderPage();

    await submitBirthdayFriend(user);
    await screen.findByRole("alert");
    await user.click(screen.getByRole("button", { name: SUBMIT }));

    await screen.findByRole("group", { name: "Pick a message" });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("shows different messages on request, telling the backend which ones were seen", async () => {
    const others = ["Fresh one.", "Fresh two.", "Fresh three."].map((text, index) => ({
      id: `new${index + 1}`,
      text,
    }));
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(jsonResponse({ suggestions, source: "bank" }))
      .mockResolvedValueOnce(jsonResponse({ suggestions: others, source: "llm" }));
    vi.stubGlobal("fetch", fetchMock);
    const user = userEvent.setup();
    renderPage();

    await submitBirthdayFriend(user);
    await user.click(await screen.findByRole("button", { name: "Show me different ones" }));

    const choices = await screen.findByRole("group", { name: "Pick a message" });
    expect(await within(choices).findByRole("radio", { name: "Fresh one." })).toBeChecked();
    expect(within(choices).queryByRole("radio", { name: texts[0] })).not.toBeInTheDocument();
    expect(sentBody(fetchMock, 1)).toEqual({
      occasion: "Birthday",
      relationship: "Friend",
      seen: ["id1", "id2", "id3"],
    });
  });

  it("starts over with no seen messages when the pair changes", async () => {
    const fetchMock = stubSuggestions();
    const user = userEvent.setup();
    renderPage();

    await submitBirthdayFriend(user);
    await screen.findByRole("group", { name: "Pick a message" });
    await user.click(screen.getByRole("button", { name: "Colleague" }));
    await user.click(screen.getByRole("button", { name: SUBMIT }));

    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    expect(sentBody(fetchMock, 1)).toEqual({
      occasion: "Birthday",
      relationship: "Colleague",
      seen: [],
    });
  });

  it("limits typed values to 40 characters", async () => {
    const user = userEvent.setup();
    renderPage();

    await user.click(
      within(screen.getByRole("group", { name: "Occasion" })).getByRole("button", {
        name: "Other",
      }),
    );
    await user.click(
      within(screen.getByRole("group", { name: "Relationship" })).getByRole("button", {
        name: "Other",
      }),
    );

    expect(screen.getByLabelText("Other occasion")).toHaveAttribute("maxLength", "40");
    expect(screen.getByLabelText("Other relationship")).toHaveAttribute("maxLength", "40");
  });

  it("tells the person to slow down when rate limited", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>().mockResolvedValue(
        jsonResponse(
          {
            error: {
              code: "RATE_LIMITED",
              message: "Too many requests. Please try again in 42 seconds.",
            },
          },
          429,
        ),
      ),
    );
    const user = userEvent.setup();
    renderPage();

    await submitBirthdayFriend(user);

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Too many requests");
    expect(alert).toHaveTextContent("Please try again in 42 seconds.");
  });
});
