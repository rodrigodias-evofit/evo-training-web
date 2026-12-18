import { expect, test, type Page } from '@playwright/test';

// HIST-ET-022, critério 21: o painel do PDF aparece no WOD publicado, gera, baixa com o nome e cabe em 360 px.
const MOCK = 'http://127.0.0.1:4317';
const PASSWORD = 'senha-de-teste-10';
const PUBLISHED = '0190a000-0000-7000-8000-b0d000000001'; // "Treino de sexta", de e2e/wods-mock.mjs
const DRAFT = '0190a000-0000-7000-8000-b0d000000002';
const overflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
test.beforeEach(async ({ request }) => { await request.post(`${MOCK}/__test/reset`); });

async function login(page: Page) {
  await page.goto('/login');
  await page.getByLabel('E-mail').fill('aluno@exemplo.test'); // este usuário falso é treinador
  await page.getByLabel('Senha', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await page.waitForURL(/\/athletes$/);
}

test('WOD publicado: "Gerar PDF", espera, "Baixar" com o nome do arquivo; a 360 px sem rolagem lateral', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await login(page);
  await page.goto(`/wods/${PUBLISHED}`);
  await expect(page.getByRole('heading', { name: 'PDF do WOD' })).toBeVisible();
  await expect(page.getByText('O PDF deste WOD ainda não foi pedido.')).toBeVisible();
  expect(await overflow(page)).toBeLessThanOrEqual(0);
  await page.getByRole('button', { name: 'Gerar PDF' }).click();
  await expect(page.getByText('PDF pronto: WOD_Treino_de_sexta.pdf (1 página)')).toBeVisible({ timeout: 15_000 });
  await expect(page.getByRole('button', { name: 'Regerar' })).toHaveCount(0);
  const download = page.waitForEvent('download');
  await page.getByRole('link', { name: 'Baixar' }).click();
  expect((await download).suggestedFilename()).toBe('WOD_Treino_de_sexta.pdf');
  expect(await overflow(page)).toBeLessThanOrEqual(0);
});

test('WOD em rascunho: o painel do PDF não aparece', async ({ page }) => {
  await login(page);
  await page.goto(`/wods/${DRAFT}`);
  await expect(page.getByRole('heading', { name: 'Treino de segunda' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'PDF do WOD' })).toHaveCount(0);
});
