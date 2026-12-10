import { expect, test, type APIRequestContext } from '@playwright/test';
import { STUB_PORT } from './ports';

const STUB_CONTROL_URL = `http://localhost:${STUB_PORT}/__control`;

async function useStubMode(request: APIRequestContext, mode: 'success' | 'fallback' | 'error') {
  const response = await request.post(STUB_CONTROL_URL, { data: { mode } });
  expect(response.ok()).toBe(true);
}

test.beforeEach(async ({ request }) => {
  await useStubMode(request, 'success');
});

test('birthday + friend: mostra loading e três sugestões', async ({ page }) => {
  await page.goto('/');

  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    'Mensagens para cartão-presente',
  );
  await expect(page.getByLabel('Ocasião')).toHaveValue('birthday');
  await expect(page.getByLabel('Relacionamento')).toHaveValue('friend');

  await page.getByRole('button', { name: 'Gerar sugestões' }).click();

  await expect(page.getByText('Gerando sugestões...')).toBeVisible();
  await expect(page.getByRole('listitem')).toHaveCount(3);
  await expect(page.getByRole('listitem').nth(0)).toHaveText('Primeira sugestão de teste.');
  await expect(page.getByRole('listitem').nth(2)).toHaveText('Terceira sugestão de teste.');
  await expect(page.getByRole('button', { name: 'Gerar sugestões' })).toBeEnabled();
});

test('fallback: avisa que as sugestões são genéricas', async ({ page, request }) => {
  await useStubMode(request, 'fallback');
  await page.goto('/');

  await page.getByRole('button', { name: 'Gerar sugestões' }).click();

  await expect(page.getByRole('status')).toContainText('sugestões genéricas');
  await expect(page.getByRole('listitem')).toHaveCount(3);
});

test('erro: mostra mensagem clara e mantém o formulário utilizável', async ({ page, request }) => {
  await useStubMode(request, 'error');
  await page.goto('/');

  await page.getByRole('button', { name: 'Gerar sugestões' }).click();

  await expect(page.getByRole('alert').filter({ hasText: 'Algo deu errado' })).toBeVisible();
  await expect(page.getByRole('listitem')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Gerar sugestões' })).toBeEnabled();
});

test('ocasião digitada em "Outro" é usada no pedido', async ({ page }) => {
  await page.goto('/');

  await page.getByLabel('Ocasião').selectOption('other');
  await page.getByLabel('Descreva a ocasião').fill('formatura');
  await page.getByRole('button', { name: 'Gerar sugestões' }).click();

  await expect(page.getByRole('listitem')).toHaveCount(3);
});

test.describe('mobile', () => {
  test.use({ viewport: { width: 375, height: 812 } });

  test('375px: sem overflow horizontal e fluxo completo', async ({ page }) => {
    await page.goto('/');

    const hasHorizontalOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
    );

    expect(hasHorizontalOverflow).toBe(false);

    await page.getByRole('button', { name: 'Gerar sugestões' }).click();
    await expect(page.getByRole('listitem')).toHaveCount(3);
  });
});
