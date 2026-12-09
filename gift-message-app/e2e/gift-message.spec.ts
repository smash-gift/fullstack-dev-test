import { expect, test, type Page } from '@playwright/test';

// The same variable compose passes to the fake provider: it is read when the
// emulator starts, so one run covers only one mode.
const fakeMode = process.env.FAKE_LLM_MODE || 'ok';

async function requestSuggestions(
  page: Page,
  occasion: string,
  relationship: string,
) {
  await page.goto('/');
  await page.getByLabel('Ocasião').fill(occasion);
  await page.getByLabel('Relacionamento').fill(relationship);
  await page.getByRole('button', { name: 'Gerar mensagens' }).click();
  return page.getByRole('region', { name: 'Sugestões' });
}

test('Birthday + Friend shows 3 suggestions', async ({ page }) => {
  test.skip(fakeMode !== 'ok', 'needs the fake provider in ok mode');

  const results = await requestSuggestions(page, 'Aniversário', 'Amiga');

  await expect(results.getByRole('listitem')).toHaveCount(3);
  await expect(results.getByText(/aniversário/i).first()).toBeVisible();
  await expect(results.getByText('Estas são mensagens padrão')).toBeHidden();
});

test('a failing provider shows the fallback notice', async ({ page }) => {
  test.skip(fakeMode === 'ok', 'needs the fake provider in a failure mode');

  // Not the pair above, whose ok answer may still be in the cache.
  const results = await requestSuggestions(page, 'Formatura', 'Irmão');

  // In timeout mode the fallback waits for the API's 12 s budget.
  await expect(results.getByText('Estas são mensagens padrão')).toBeVisible({
    timeout: 20_000,
  });
  await expect(results.getByRole('listitem')).toHaveCount(3);
});
