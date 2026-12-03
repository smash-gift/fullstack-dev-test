import { expect, test, type Page } from "@playwright/test";

async function pick(page: Page, group: string, option: string) {
  await page.getByRole("group", { name: group }).getByText(option, { exact: true }).click();
}

test("Birthday + Friend shows AI suggestions end to end", async ({ page }) => {
  await page.goto("/");

  await pick(page, "Occasion", "Birthday");
  await pick(page, "Relationship", "Friend");
  await page.getByRole("button", { name: /suggest messages/i }).click();

  const items = page.getByRole("listitem");
  await expect(items).toHaveCount(3);
  await expect(items.first()).toContainText(/birthday/i);
  await expect(page.getByText(/showing standard messages/i)).toBeHidden();
});

test("LLM failure shows fallback messages with a notice", async ({ page }) => {
  await page.goto("/");

  await pick(page, "Occasion", "Other");
  await page.getByRole("textbox", { name: /other occasion/i }).fill("Simulate failure");
  await pick(page, "Relationship", "Colleague");
  await page.getByRole("button", { name: /suggest messages/i }).click();

  await expect(page.getByText(/showing standard messages/i)).toBeVisible();
  await expect(page.getByRole("listitem")).toHaveCount(3);
});
