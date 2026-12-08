import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { setupServer } from "msw/node";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import HomePage from "./page";

const requestId = "3f0c8a52-6c0e-4a4b-9d2f-0a6c2f0f6b11";
const LLM_MESSAGES = [
  "Happy birthday to a wonderful friend!",
  "Another year, another reason to celebrate you.",
  "Wishing you a great day.",
];
const GENERIC = "We couldn't get suggestions right now. Please try again.";

const server = setupServer();
let sent: unknown[] = [];

beforeAll(() => server.listen({ onUnhandledFrame: "error" }));
afterEach(() => {
  server.resetHandlers();
  sent = [];
});
afterAll(() => server.close());

function backend(respond: () => Response | Promise<Response>) {
  server.use(
    http.post("*/api/suggestions", async ({ request }) => {
      sent.push(await request.json());
      return respond();
    }),
  );
}

const ok = (extra: object = {}) =>
  HttpResponse.json({ suggestions: LLM_MESSAGES, source: "llm", requestId, ...extra });

const failure = (status: number, code: string, extra: object = {}, headers = {}) =>
  HttpResponse.json(
    { error: { code, message: "technical detail", ...extra }, requestId },
    { status, headers },
  );

const occasionInput = () => screen.getByRole("textbox", { name: "Occasion" });
const relationshipInput = () => screen.getByRole("textbox", { name: "Relationship" });
const submitButton = () => screen.getByRole("button", { name: "Get suggestions" });
const chip = (group: string, name: string) =>
  within(screen.getByRole("group", { name: group })).getByRole("button", { name });

function setup() {
  const user = userEvent.setup();
  render(<HomePage />);
  return user;
}

async function submitBirthdayFriend() {
  const user = setup();
  await user.click(chip("Occasion", "Birthday"));
  await user.click(chip("Relationship", "Friend"));
  await user.click(submitButton());
  return user;
}

describe("HomePage", () => {
  it("starts idle with only the form", () => {
    setup();

    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(/gift card message/i);
    expect(screen.queryByRole("heading", { level: 2 })).not.toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.getByRole("status")).toBeEmptyDOMElement();
  });

  it("offers every preset as a chip", () => {
    setup();

    const names = (group: string) =>
      within(screen.getByRole("group", { name: group }))
        .getAllByRole("button")
        .map((button) => button.textContent);

    expect(names("Occasion")).toEqual([
      "Birthday",
      "Wedding",
      "Thank you",
      "Graduation",
      "New baby",
      "Get well",
      "Sympathy",
    ]);
    expect(names("Relationship")).toEqual([
      "Friend",
      "Partner",
      "Parent",
      "Sibling",
      "Colleague",
      "Boss",
    ]);
  });

  it("fills the input from a chip and releases the chip on edit", async () => {
    const user = setup();

    await user.click(chip("Occasion", "Wedding"));
    expect(occasionInput()).toHaveValue("Wedding");
    expect(chip("Occasion", "Wedding")).toHaveAttribute("aria-pressed", "true");
    expect(chip("Occasion", "Birthday")).toHaveAttribute("aria-pressed", "false");

    await user.type(occasionInput(), " party");
    expect(chip("Occasion", "Wedding")).toHaveAttribute("aria-pressed", "false");
  });

  it("shows inline validation errors and sends nothing", async () => {
    const user = setup();

    await user.type(occasionInput(), "a");
    await user.type(relationshipInput(), "<boss>");
    await user.click(submitButton());

    expect(occasionInput()).toHaveAccessibleDescription("Use 2 to 50 characters");
    expect(occasionInput()).toHaveAttribute("aria-invalid", "true");
    expect(relationshipInput()).toHaveAccessibleDescription(
      "Use only letters, numbers, spaces and ' - & , .",
    );
    expect(occasionInput()).toHaveFocus();
    expect(sent).toEqual([]);

    await user.type(occasionInput(), "b");
    expect(occasionInput()).not.toHaveAttribute("aria-invalid", "true");
  });

  it("submits with Enter, sending normalized values and keeping the typed ones", async () => {
    backend(() => ok());
    const user = setup();

    await user.type(occasionInput(), "  Mom’s   day ");
    await user.type(relationshipInput(), "Parent{Enter}");

    await screen.findByRole("heading", { name: "Suggestions for you" });
    expect(sent).toEqual([{ occasion: "Mom's day", relationship: "Parent", regenerate: false }]);
    expect(occasionInput()).toHaveValue("  Mom’s   day ");
  });

  it("announces loading and disables submit", async () => {
    let release = () => {};
    const gate = new Promise<void>((resolve) => (release = resolve));
    backend(async () => {
      await gate;
      return ok();
    });

    await submitBirthdayFriend();

    expect(screen.getByRole("status")).toHaveTextContent("Getting suggestions");
    expect(submitButton()).toBeDisabled();

    release();
    await screen.findByRole("heading", { name: "Suggestions for you" });
    expect(screen.getByRole("status")).toHaveTextContent("Suggestions for you");
    expect(submitButton()).toBeEnabled();
  });

  it("shows message cards that can be copied", async () => {
    backend(() => ok());

    const user = await submitBirthdayFriend();

    await screen.findByRole("heading", { name: "Suggestions for you" });
    const cards = screen.getAllByRole("listitem");
    expect(cards.map((card) => card.querySelector("p")?.textContent)).toEqual(LLM_MESSAGES);
    expect(screen.getByRole("button", { name: "Generate new ones" })).toBeInTheDocument();

    const copy = within(cards[1]!).getByRole("button", { name: "Copy" });
    expect(copy).toHaveAccessibleDescription(LLM_MESSAGES[1]);
    await user.click(copy);

    expect(await navigator.clipboard.readText()).toBe(LLM_MESSAGES[1]);
    expect(await within(cards[1]!).findByRole("button", { name: "Copied" })).toBeInTheDocument();
  });

  it("shows a neutral title for fallback messages, with nothing technical", async () => {
    backend(() => ok({ source: "fallback", category: "birthday" }));

    await submitBirthdayFriend();

    await screen.findByRole("heading", { name: "Popular messages for birthdays" });
    expect(screen.getAllByRole("button", { name: "Copy" })).toHaveLength(3);
    expect(screen.getByRole("button", { name: "Generate new ones" })).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(document.body).not.toHaveTextContent(/error|unavailable|fallback|couldn't|AI|model/);
  });

  it("uses the classic title for the general category", async () => {
    backend(() => ok({ source: "fallback", category: "general" }));

    await submitBirthdayFriend();

    expect(
      await screen.findByRole("heading", { name: "Classic messages you can use" }),
    ).toBeInTheDocument();
  });

  it("shows server field errors inline", async () => {
    backend(() => failure(400, "INVALID_INPUT", { fields: ["relationship"] }));

    await submitBirthdayFriend();

    await waitFor(() => expect(relationshipInput()).toHaveAttribute("aria-invalid", "true"));
    expect(relationshipInput()).toHaveAccessibleDescription("Check this field");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("asks to slow down on 429", async () => {
    backend(() => failure(429, "RATE_LIMITED", {}, { "retry-after": "30" }));

    await submitBirthdayFriend();

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "You're going a bit fast. Try again in 30 seconds.",
    );
  });

  it.each([
    ["500", () => failure(500, "INTERNAL_ERROR")],
    ["503", () => failure(503, "UPSTREAM_UNAVAILABLE")],
    ["network failure", () => HttpResponse.error()],
  ])("shows the generic message on %s", async (_name, respond) => {
    backend(respond);

    await submitBirthdayFriend();

    expect(await screen.findByRole("alert")).toHaveTextContent(GENERIC);
    expect(document.body).not.toHaveTextContent("technical detail");
    expect(submitButton()).toBeEnabled();
  });

  it('resends the same inputs with regenerate on "Generate new ones"', async () => {
    backend(() => ok());
    const user = await submitBirthdayFriend();
    const again = await screen.findByRole("button", { name: "Generate new ones" });

    // Edits made after the results must not change what is regenerated.
    await user.type(occasionInput(), " party");
    await user.click(again);

    await screen.findByRole("heading", { name: "Suggestions for you" });
    expect(sent).toEqual([
      { occasion: "Birthday", relationship: "Friend", regenerate: false },
      { occasion: "Birthday", relationship: "Friend", regenerate: true },
    ]);
  });
});
