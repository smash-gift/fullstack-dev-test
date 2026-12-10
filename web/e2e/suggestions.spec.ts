import { expect, test, type Page } from "@playwright/test";

import { mockSuggestions } from "./mock-data";

/** Every URL the browser requests, to check it only ever talks to the web app. */
function recordRequests(page: Page): string[] {
  const urls: string[] = [];
  page.on("request", (request) => urls.push(request.url()));
  return urls;
}

test("suggests three messages for Birthday + Friend and writes the chosen one on the card", async ({
  page,
  baseURL,
}) => {
  const urls = recordRequests(page);
  // The order varies: the second project gets the same messages from the shared bank.
  const messages = mockSuggestions("Birthday", "Friend");

  await page.goto("/");
  await page.getByRole("button", { name: "Birthday" }).click();
  await page.getByRole("button", { name: "Friend" }).click();
  await page.getByRole("button", { name: "Suggest messages for my card" }).click();

  await Promise.all(
    messages.map((message) => expect(page.getByRole("radio", { name: message })).toBeVisible()),
  );
  await expect(page.getByRole("radio").first()).toBeChecked();
  await expect(page.getByText("Our AI writer is unavailable")).toBeHidden();

  // Choose a message that is not the one already chosen.
  const checked = await Promise.all(
    messages.map((message) => page.getByRole("radio", { name: message }).isChecked()),
  );
  const chosen = messages[checked.indexOf(false)];
  await page.getByRole("radio", { name: chosen }).check();
  // Shown twice: in the list of choices and written on the card.
  await expect(page.getByText(chosen, { exact: true })).toHaveCount(2);

  // The browser never calls the backend or the model directly.
  expect(urls.every((url) => url.startsWith(baseURL!))).toBe(true);
});

test("serves standard messages, with a notice, when the AI writer fails", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Other" }).first().click();
  await page.getByLabel("Other occasion").fill("Outage party");
  await page.getByRole("button", { name: "Friend" }).click();
  await page.getByRole("button", { name: "Suggest messages for my card" }).click();

  await expect(page.getByText("Our AI writer is unavailable right now")).toBeVisible();
  // Three standard messages plus "Write my own message".
  await expect(page.getByRole("radio")).toHaveCount(4);
});
