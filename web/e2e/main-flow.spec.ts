import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

// Two stacks, because one backend cannot be both: BASE_URL uses the fake provider,
// FALLBACK_BASE_URL has no GEMINI_API_KEY.
const FALLBACK_BASE_URL = process.env.FALLBACK_BASE_URL ?? "http://localhost:3101";

async function pickChip(page: Page, name: string) {
  const chip = page.getByRole("button", { name, exact: true });
  // A click that lands before hydration is lost, so retry until the chip reacts.
  await expect(async () => {
    await chip.click();
    await expect(chip).toHaveAttribute("aria-pressed", "true", { timeout: 500 });
  }).toPass();
}

async function requestBirthdayForFriend(page: Page) {
  await pickChip(page, "Birthday");
  await pickChip(page, "Friend");
  await page.getByRole("button", { name: "Get suggestions" }).click();
}

async function expectCards(page: Page, title: string) {
  const results = page.getByRole("region", { name: title });
  await expect(results).toBeVisible();
  const count = await results.getByRole("listitem").count();
  expect(count).toBeGreaterThanOrEqual(2);
  expect(count).toBeLessThanOrEqual(3);
  await expect(results.getByRole("button", { name: "Copy" })).toHaveCount(count);
}

async function expectNoSeriousViolations(page: Page) {
  const { violations } = await new AxeBuilder({ page }).analyze();
  const blocking = violations.filter(({ impact }) => impact === "serious" || impact === "critical");
  expect(blocking).toEqual([]);
}

test("Birthday + Friend via chips shows suggestion cards", async ({ page }) => {
  await page.goto("/");
  await requestBirthdayForFriend(page);

  await expectCards(page, "Suggestions for you");
});

test("without an API key, shows fallback cards and no error wording", async ({ page }) => {
  await page.goto(FALLBACK_BASE_URL);
  await requestBirthdayForFriend(page);

  await expectCards(page, "Popular messages for birthdays");
  await expect(page.locator("main")).not.toContainText(
    /error|fail|unavailable|went wrong|couldn't|try again|fallback/i,
  );
});

test("shows an inline error for an empty field", async ({ page }) => {
  await page.goto("/");
  await pickChip(page, "Birthday");
  await page.getByRole("button", { name: "Get suggestions" }).click();

  const relationship = page.getByRole("textbox", { name: "Relationship" });
  await expect(relationship).toHaveAttribute("aria-invalid", "true");
  await expect(relationship).toHaveAccessibleDescription("Use 2 to 50 characters");
  await expect(relationship).toBeFocused();
  await expect(page.getByRole("textbox", { name: "Occasion" })).not.toHaveAttribute("aria-invalid");
});

test("main page has no serious or critical accessibility violations", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("button", { name: "Get suggestions" })).toBeVisible();
  await expectNoSeriousViolations(page);

  await requestBirthdayForFriend(page);
  await expectCards(page, "Suggestions for you");
  await expectNoSeriousViolations(page);
});
