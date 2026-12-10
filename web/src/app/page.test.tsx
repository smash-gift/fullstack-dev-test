import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import Home from "./page";

const suggestions = [
  "Happy birthday! Wishing you a year full of laughter and good friends.",
  "Another year older, still the best company. Have a fantastic birthday!",
  "Cheers to you on your birthday. May this year bring everything you hope for.",
];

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

async function submitBirthdayFriend(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole("button", { name: "Birthday" }));
  await user.click(screen.getByRole("button", { name: "Friend" }));
  await user.click(screen.getByRole("button", { name: "Suggest messages" }));
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("Home page", () => {
  it("disables the submit button until both fields are filled", async () => {
    const user = userEvent.setup();
    renderPage();
    const submit = screen.getByRole("button", { name: "Suggest messages" });

    expect(submit).toBeDisabled();
    await user.click(screen.getByRole("button", { name: "Birthday" }));
    expect(submit).toBeDisabled();
    await user.type(screen.getByLabelText("Relationship"), "Neighbor");
    expect(submit).toBeEnabled();
  });

  it("shows a loading state, then three suggestions for Birthday + Friend", async () => {
    const response = deferred<Response>();
    const fetchMock = vi.fn<typeof fetch>().mockReturnValue(response.promise);
    vi.stubGlobal("fetch", fetchMock);
    const user = userEvent.setup();
    renderPage();

    await user.click(screen.getByRole("button", { name: "Birthday" }));
    await user.click(screen.getByRole("button", { name: "Friend" }));
    await user.click(screen.getByRole("button", { name: "Suggest messages" }));

    expect(screen.getByRole("status", { name: "Loading suggestions" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Writing suggestions…" })).toBeDisabled();

    response.resolve(jsonResponse({ suggestions, source: "llm" }));

    const list = await screen.findByRole("region", { name: "Suggestions" });
    expect(within(list).getAllByRole("listitem")).toHaveLength(3);
    expect(within(list).getByText(suggestions[0])).toBeInTheDocument();

    expect(fetchMock).toHaveBeenCalledWith(
      "/api/suggestions",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({ occasion: "Birthday", relationship: "Friend" }),
      }),
    );
  });

  it("sends typed free-text values, trimmed", async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValue(jsonResponse({ suggestions, source: "llm" }));
    vi.stubGlobal("fetch", fetchMock);
    const user = userEvent.setup();
    renderPage();

    await user.type(screen.getByLabelText("Occasion"), "  Retirement ");
    await user.type(screen.getByLabelText("Relationship"), "Mentor");
    await user.click(screen.getByRole("button", { name: "Suggest messages" }));

    await screen.findByRole("region", { name: "Suggestions" });
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/suggestions",
      expect.objectContaining({
        body: JSON.stringify({ occasion: "Retirement", relationship: "Mentor" }),
      }),
    );
  });

  it("tells the person when the suggestions are standard ones", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>().mockResolvedValue(jsonResponse({ suggestions, source: "fallback" })),
    );
    const user = userEvent.setup();
    renderPage();

    await user.click(screen.getByRole("button", { name: "Birthday" }));
    await user.click(screen.getByRole("button", { name: "Friend" }));
    await user.click(screen.getByRole("button", { name: "Suggest messages" }));

    const list = await screen.findByRole("region", { name: "Suggestions" });
    expect(within(list).getByText(/AI writer is unavailable/)).toBeInTheDocument();
    expect(within(list).getAllByRole("listitem")).toHaveLength(3);
  });

  it("shows no notice for AI-generated suggestions", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>().mockResolvedValue(jsonResponse({ suggestions, source: "llm" })),
    );
    const user = userEvent.setup();
    renderPage();

    await user.click(screen.getByRole("button", { name: "Birthday" }));
    await user.click(screen.getByRole("button", { name: "Friend" }));
    await user.click(screen.getByRole("button", { name: "Suggest messages" }));

    await screen.findByRole("region", { name: "Suggestions" });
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
    await user.click(screen.getByRole("button", { name: "Suggest messages" }));

    await screen.findByRole("region", { name: "Suggestions" });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("limits each field to 40 characters", () => {
    renderPage();

    expect(screen.getByLabelText("Occasion")).toHaveAttribute("maxLength", "40");
    expect(screen.getByLabelText("Relationship")).toHaveAttribute("maxLength", "40");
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
