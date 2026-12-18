import { expect, test, type APIRequestContext, type Page } from '@playwright/test';

const MOCK = 'http://127.0.0.1:4317';
const PASSWORD = 'senha-de-teste-10';
const control = (request: APIRequestContext, path: string, data: object = {}) => request.post(`${MOCK}/__test/${path}`, { data });
const overflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
test.beforeEach(async ({ request }) => { await control(request, 'reset'); });

async function login(page: Page, email: string) {
  await page.goto('/login');
  await page.getByLabel('E-mail').fill(email);
  await page.getByLabel('Senha', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await page.waitForURL(/\/athletes$/);
}
const rows = (page: Page) => page.getByRole('table', { name: 'Registros de auditoria' }).getByRole('row');

test.describe('auditoria', () => {
  test('administrador vê os registros, filtra por ação e por período (último dia incluído) e os filtros ficam no endereço', async ({ page }) => {
    await login(page, 'admin@exemplo.test');
    await page.getByRole('link', { name: 'Auditoria' }).click();
    await expect(rows(page)).toHaveCount(7); // cabeçalho + 6 registros
    await expect(rows(page).nth(1)).toContainText('Acesso negado');
    await expect(rows(page).nth(1)).toContainText('Rota: GET /v1/athletes/:athleteId');
    await expect(rows(page).filter({ hasText: 'Falhou ao entrar' })).toHaveCount(1);
    await expect(rows(page).filter({ hasText: 'Falhou ao entrar' })).toContainText('Sistema');
    await page.getByLabel('Ação', { exact: true }).selectOption('link.change');
    await expect(rows(page)).toHaveCount(3);
    await expect(rows(page).filter({ hasText: 'Aluno Um Exemplo' })).toContainText('de Sem treinador para Treinador Exemplo');
    await expect(rows(page).filter({ hasText: 'Bruna Exemplo' })).toContainText('de Treinador Exemplo para Usuário removido');
    await page.getByLabel('Ação', { exact: true }).selectOption('');
    await page.getByLabel('De', { exact: true }).fill('2026-12-10');
    await page.getByLabel('Até', { exact: true }).fill('2026-12-10');
    await expect(rows(page)).toHaveCount(3); // 12:00 e 07:00 em Brasília, os dois no último dia
    await expect(page).toHaveURL(/\?from=2026-12-10&to=2026-12-10$/);
    await page.getByLabel('Até', { exact: true }).fill('2026-12-09');
    await expect(page.locator('main').getByRole('alert')).toHaveText('A data inicial não pode ser depois da data final.');
    await page.goto('/audit?action=auth.login&from=2026-12-01'); // o endereço restaura os filtros
    await expect(page.getByLabel('Ação', { exact: true })).toHaveValue('auth.login');
    await expect(page.getByLabel('De', { exact: true })).toHaveValue('2026-12-01');
    await expect(rows(page)).toHaveCount(2);
    await expect(rows(page).nth(1)).toContainText('Aparelho: navegador');
    await expect(page.locator('main')).not.toContainText('sessionId');
  });
  test('pessoa e "Carregar mais"', async ({ page, request }) => {
    await control(request, 'seed-audit', { count: 120 });
    await login(page, 'admin@exemplo.test');
    await page.goto('/audit');
    await expect(rows(page)).toHaveCount(51);
    await page.getByRole('button', { name: 'Carregar mais' }).click();
    await expect(rows(page)).toHaveCount(101);
    await page.getByRole('button', { name: 'Carregar mais' }).click();
    await expect(rows(page)).toHaveCount(127);
    await expect(page.getByRole('button', { name: 'Carregar mais' })).toHaveCount(0);
    await page.getByLabel('Pessoa', { exact: true }).selectOption({ label: 'Administrador Exemplo' });
    await expect(rows(page)).toHaveCount(51);
  });
  test('trocar o treinador cria um registro novo na auditoria', async ({ page }) => {
    await login(page, 'admin@exemplo.test');
    await page.goto('/athletes/0190a000-0000-7000-8000-0000000000d1');
    await page.getByLabel('Treinador do aluno').selectOption({ label: 'Treinador Dois Exemplo' });
    await page.getByRole('button', { name: 'Salvar vínculo' }).click();
    await expect(page.getByText('Treinador: Treinador Dois Exemplo', { exact: true })).toBeVisible();
    await page.goto('/audit?action=link.change');
    await expect(rows(page).nth(1)).toContainText('de Treinador Exemplo para Treinador Dois Exemplo');
  });
  test('treinador abre /audit e vê "sem permissão"; o menu não mostra Auditoria', async ({ page }) => {
    await login(page, 'aluno@exemplo.test'); // este usuário falso é treinador
    await expect(page.getByRole('link', { name: 'Auditoria' })).toHaveCount(0);
    await page.goto('/audit');
    await expect(page.getByText('Você não tem acesso a esta tela.')).toBeVisible();
    await expect(page.getByRole('table')).toHaveCount(0);
  });
  test('sem uso do atributo style e sem violação da CSP', async ({ page }) => {
    const errors: string[] = [];
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
    await login(page, 'admin@exemplo.test');
    await page.goto('/audit');
    await expect(rows(page)).toHaveCount(7);
    expect(await page.locator('main [style]').count()).toBe(0);
    expect(errors.filter((e) => /Content Security Policy|CSP/i.test(e))).toEqual([]);
  });
});

test.describe('360 px e só com teclado', () => {
  test.use({ viewport: { width: 360, height: 740 } });
  test('a auditoria cabe sem rolagem horizontal; alvos de 44 px', async ({ page }) => {
    await login(page, 'admin@exemplo.test');
    await page.goto('/audit');
    await expect(rows(page)).toHaveCount(7);
    await page.waitForLoadState('networkidle');
    expect(await overflow(page)).toBeLessThanOrEqual(0);
    for (const loc of [page.getByLabel('Ação', { exact: true }), page.getByLabel('Pessoa', { exact: true }), page.getByLabel('De', { exact: true }), page.getByLabel('Até', { exact: true })]) expect((await loc.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  });
  test('filtrar por ação só com o teclado', async ({ page }) => {
    await login(page, 'admin@exemplo.test');
    await page.goto('/audit');
    await expect(rows(page)).toHaveCount(7);
    const action = page.getByLabel('Ação', { exact: true });
    await action.focus();
    await page.keyboard.type('Trocou'); // seleciona pelo texto da opção
    await expect(action).toHaveValue('link.change');
    await expect(rows(page)).toHaveCount(3);
    await page.keyboard.press('Tab');
    await expect(page.getByLabel('Pessoa', { exact: true })).toBeFocused();
  });
});
