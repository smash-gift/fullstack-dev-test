import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import Home from "@/app/page";
import { fetchSuggestions, type ApiResult } from "@/lib/suggestions/api-client";

vi.mock("@/lib/suggestions/api-client", () => ({ fetchSuggestions: vi.fn() }));

const mockedFetch = vi.mocked(fetchSuggestions);

const LLM_SUGGESTIONS = [
  "Happy birthday to my favorite person!",
  "Another year of adventures together. Cheers!",
  "Wishing you the best birthday yet.",
];

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((r) => (resolve = r));
  return { promise, resolve };
}

async function chooseAndSubmit(occasion: string, relationship: string) {
  const user = userEvent.setup();
  render(<Home />);
  await user.click(within(screen.getByRole("group", { name: "Occasion" })).getByRole("radio", { name: occasion }));
  await user.click(
    within(screen.getByRole("group", { name: "Relationship" })).getByRole("radio", { name: relationship }),
  );
  await user.click(screen.getByRole("button", { name: /suggest messages/i }));
  return user;
}

describe("Message suggester page", () => {
  beforeEach(() => mockedFetch.mockReset());

  it("shows loading and then the suggestions for Birthday + Friend", async () => {
    const pending = deferred<ApiResult>();
    mockedFetch.mockReturnValue(pending.promise);

    await chooseAndSubmit("Birthday", "Friend");

    expect(mockedFetch).toHaveBeenCalledWith({ occasion: "Birthday", relationship: "Friend" }, expect.any(AbortSignal));
    expect(screen.getByRole("status")).toHaveTextContent(/generating suggestions/i);
    expect(screen.getByRole("button", { name: /generating/i })).toBeDisabled();

    pending.resolve({ success: true, data: { suggestions: LLM_SUGGESTIONS, source: "llm" } });

    const items = await screen.findAllByRole("listitem");
    expect(items.map((item) => item.textContent)).toEqual(LLM_SUGGESTIONS);
    expect(screen.queryByText(/standard messages/i)).not.toBeInTheDocument();
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });

  it("shows a clear error and lets the user retry", async () => {
    mockedFetch
      .mockResolvedValueOnce({
        success: false,
        error: { code: "UPSTREAM_UNAVAILABLE", message: "The suggestion service is unavailable right now." },
      })
      .mockResolvedValueOnce({ success: true, data: { suggestions: LLM_SUGGESTIONS, source: "llm" } });

    const user = await chooseAndSubmit("Birthday", "Friend");

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(/couldn't get suggestions/i);
    expect(alert).toHaveTextContent("The suggestion service is unavailable right now.");

    await user.click(within(alert).getByRole("button", { name: /try again/i }));

    expect(await screen.findAllByRole("listitem")).toHaveLength(3);
    expect(mockedFetch).toHaveBeenCalledTimes(2);
  });

  it("tells the user when standard (fallback) messages are shown", async () => {
    mockedFetch.mockResolvedValue({
      success: true,
      data: { suggestions: ["Happy birthday!", "Have a great day!"], source: "fallback" },
    });

    await chooseAndSubmit("Birthday", "Friend");

    expect(await screen.findByText(/showing standard messages/i)).toBeInTheDocument();
    expect(screen.getAllByRole("listitem")).toHaveLength(2);
  });

  it("blocks submission when 'Other' is selected but left empty", async () => {
    const user = await chooseAndSubmit("Other", "Friend");

    expect(screen.getByRole("textbox", { name: /other occasion/i })).toBeInTheDocument();
    expect(within(screen.getByRole("group", { name: "Occasion" })).getByText("Required")).toBeInTheDocument();
    expect(mockedFetch).not.toHaveBeenCalled();

    await user.type(screen.getByRole("textbox", { name: /other occasion/i }), "Housewarming");
    await user.click(screen.getByRole("button", { name: /suggest messages/i }));

    expect(mockedFetch).toHaveBeenCalledWith(
      { occasion: "Housewarming", relationship: "Friend" },
      expect.any(AbortSignal),
    );
  });

  it("asks for both fields before calling the API", async () => {
    const user = userEvent.setup();
    render(<Home />);

    await user.click(screen.getByRole("button", { name: /suggest messages/i }));

    expect(screen.getAllByText("Required")).toHaveLength(2);
    expect(mockedFetch).not.toHaveBeenCalled();
  });
});
