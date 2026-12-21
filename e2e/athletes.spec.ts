import { expect, test, type APIRequestContext, type Page } from '@playwright/test';

const MOCK = 'http://127.0.0.1:4317';
const PASSWORD = 'senha-de-teste-10';
const control = (request: APIRequestContext, path: string, data: object = {}) => request.post(`${MOCK}/__test/${path}`, { data });
const overflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
const ATHLETE_1 = '0190a000-0000-7000-8000-0000000000d1';
const ATHLETE_BRUNA = '0190a000-0000-7000-8000-0000000000d2';
test.beforeEach(async ({ request }) => { await control(request, 'reset'); });

async function login(page: Page, email: string) {
  await page.goto('/login');
  await page.getByLabel('E-mail').fill(email);
  await page.getByLabel('Senha', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await page.waitForURL(/\/athletes$/);
}
const names = (page: Page) => page.getByRole('row').locator('a.gg-athlete').allTextContents();

test.describe('lista de alunos', () => {
  test('administrador vê todos os alunos ativos; treinador vê só os seus (a API decide)', async ({ page, context }) => {
    await login(page, 'admin@exemplo.test');
    await expect(page.getByRole('table', { name: 'Lista de alunos' })).toBeVisible();
    expect(await names(page)).toEqual(['Aluno Um Exemplo', 'Bruna Exemplo', 'Carlos Exemplo', 'Diana Exemplo']);
    await expect(page.getByRole('row').filter({ hasText: 'Diana Exemplo' })).toContainText('Sem treinador');
    await context.clearCookies();
    await login(page, 'aluno@exemplo.test'); // este usuário falso é treinador
    await expect(page.getByRole('table', { name: 'Lista de alunos' })).toBeVisible();
    expect(await names(page)).toEqual(['Bruna Exemplo', 'Carlos Exemplo']);
    await page.getByRole('link', { name: 'Criar treino para Bruna Exemplo' }).click();
    await expect(page).toHaveURL(new RegExp(`/athletes/${ATHLETE_BRUNA}/new-week$`));
    await expect(page.getByText('Criar treino para Bruna Exemplo')).toBeVisible();
    await expect(page.getByLabel('Objetivo da semana', { exact: true })).toBeVisible();
  });
  test('busca com atraso, filtro "Desativados" e "Carregar mais"', async ({ page, request }) => {
    await control(request, 'seed-athletes', { count: 60 });
    await login(page, 'admin@exemplo.test');
    await expect(page.getByRole('row').locator('a')).toHaveCount(50);
    await page.getByRole('button', { name: 'Carregar mais' }).click();
    await expect(page.getByRole('row').locator('a')).toHaveCount(64);
    await expect(page.getByRole('button', { name: 'Carregar mais' })).toHaveCount(0);
    await page.getByLabel('Buscar por nome').fill('bru');
    await expect(page.getByRole('row').locator('a')).toHaveCount(1);
    await expect(page.getByRole('link', { name: 'Bruna Exemplo' })).toBeVisible();
    await page.getByLabel('Buscar por nome').fill('zzz');
    await expect(page.getByText('Nenhum aluno encontrado.')).toBeVisible();
    await page.getByLabel('Buscar por nome').fill('');
    await page.getByLabel('Estado', { exact: true }).selectOption('disabled');
    await expect(page.getByRole('link', { name: 'Eduardo Exemplo' })).toBeVisible();
    await expect(page.getByRole('row').locator('a')).toHaveCount(1);
  });
  test('cada linha leva ao aluno', async ({ page }) => {
    await login(page, 'admin@exemplo.test');
    await page.getByRole('link', { name: 'Bruna Exemplo' }).click();
    await expect(page).toHaveURL(new RegExp(`/athletes/${ATHLETE_BRUNA}$`));
    await expect(page.getByRole('heading', { name: 'Bruna Exemplo' })).toBeVisible();
  });
});

test.describe('aluno', () => {
  test('administrador troca o treinador e a tela mostra o novo nome', async ({ page }) => {
    await login(page, 'admin@exemplo.test');
    await page.goto(`/athletes/${ATHLETE_1}`);
    await expect(page.getByText('Treinador: Treinador Exemplo', { exact: true })).toBeVisible();
    await expect(page.getByLabel('Treinador do aluno')).toHaveValue('0190a000-0000-7000-8000-0000000000c1');
    await page.getByLabel('Treinador do aluno').selectOption({ label: 'Treinador Dois Exemplo' });
    await page.getByRole('button', { name: 'Salvar vínculo' }).click();
    await expect(page.getByText('Vínculo salvo. Treinador: Treinador Dois Exemplo.')).toBeVisible();
    await expect(page.getByText('Treinador: Treinador Dois Exemplo', { exact: true })).toBeVisible();
    await page.reload();
    await expect(page.getByText('Treinador: Treinador Dois Exemplo', { exact: true })).toBeVisible();
  });
  test('troca ao mesmo tempo (409) avisa e desativado (422) pede outro treinador', async ({ page, request }) => {
    await login(page, 'admin@exemplo.test');
    await page.goto(`/athletes/${ATHLETE_1}`);
    await expect(page.getByLabel('Treinador do aluno')).toHaveValue('0190a000-0000-7000-8000-0000000000c1');
    await control(request, 'conflict-next');
    await page.getByLabel('Treinador do aluno').selectOption({ label: 'Treinador Dois Exemplo' });
    await page.getByRole('button', { name: 'Salvar vínculo' }).click();
    await expect(page.getByText(/Outra troca aconteceu ao mesmo tempo/)).toBeVisible();
    await expect(page.getByText('Treinador: Treinador Exemplo', { exact: true })).toBeVisible();
    await control(request, 'disable-user', { id: '0190a000-0000-7000-8000-0000000000c2' }); // a lista da tela ainda mostra este treinador
    await page.getByLabel('Treinador do aluno').selectOption({ label: 'Treinador Dois Exemplo' });
    await page.getByRole('button', { name: 'Salvar vínculo' }).click();
    await expect(page.getByText('Este treinador está desativado. Escolha outro.')).toBeVisible();
    await expect(page.getByText('Treinador: Treinador Exemplo', { exact: true })).toBeVisible();
    await expect(page.getByRole('option', { name: 'Treinador Dois Exemplo' })).toHaveCount(0);
  });
  test('treinador abre o aluno dele; aluno de outro treinador mostra "sem permissão"; aluno de outra equipe, "não encontrado"', async ({ page }) => {
    await login(page, 'aluno@exemplo.test');
    await page.goto(`/athletes/${ATHLETE_BRUNA}`);
    await expect(page.getByRole('heading', { name: 'Bruna Exemplo' })).toBeVisible();
    await expect(page.getByLabel('Treinador do aluno')).toHaveCount(0); // só o administrador troca
    await page.goto(`/athletes/${ATHLETE_1}`);
    await expect(page.getByText('Você não tem acesso a esta tela.')).toBeVisible();
    await expect(page.getByText('Fale com o administrador da equipe.')).toBeVisible();
    await expect(page.getByText('Aluno Um Exemplo')).toHaveCount(0);
    await page.goto(`/athletes/${crypto.randomUUID()}`);
    await expect(page.getByText('Aluno não encontrado')).toBeVisible();
    await page.goto('/athletes/abc');
    await expect(page.getByText('Aluno não encontrado')).toBeVisible();
  });
  test('a página não usa o atributo style e não viola a CSP', async ({ page }) => {
    const errors: string[] = [];
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
    await login(page, 'admin@exemplo.test');
    await page.goto(`/athletes/${ATHLETE_1}`);
    await expect(page.getByLabel('Treinador do aluno')).toBeVisible();
    expect(await page.locator('main [style]').count()).toBe(0);
    expect(errors.filter((e) => /Content Security Policy|CSP/i.test(e))).toEqual([]);
  });
});

test.describe('360 px e só com teclado', () => {
  test.use({ viewport: { width: 360, height: 740 } });
  test('o botão de nova tentativa tem 48 px de altura e recupera a lista', async ({ page }) => {
    await page.route('**/bff/athletes?*', (route) => route.fulfill({ status: 500, json: {} }), { times: 1 });
    await login(page, 'aluno@exemplo.test');
    const retry = page.getByRole('button', { name: 'Tentar de novo' });
    await expect(retry).toBeVisible();
    const box = await retry.boundingBox();
    expect(box!.height).toBeGreaterThanOrEqual(48);
    expect(box!.width).toBeGreaterThanOrEqual(44);
    await retry.click();
    await expect(page.getByRole('table', { name: 'Lista de alunos' })).toBeVisible();
  });
  test('lista e aluno cabem sem rolagem horizontal; alvos de 44 px', async ({ page }) => {
    await login(page, 'admin@exemplo.test');
    await expect(page.getByRole('link', { name: 'Bruna Exemplo' })).toBeVisible();
    await page.waitForLoadState('networkidle');
    expect(await overflow(page)).toBeLessThanOrEqual(0);
    for (const loc of [page.getByLabel('Buscar por nome'), page.getByLabel('Estado', { exact: true }), page.getByRole('link', { name: 'Bruna Exemplo' })]) expect((await loc.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    await page.goto(`/athletes/${ATHLETE_1}`);
    await expect(page.getByLabel('Treinador do aluno')).toBeVisible();
    await page.waitForLoadState('networkidle');
    expect(await overflow(page)).toBeLessThanOrEqual(0);
    for (const b of await page.getByRole('button').all()) if (await b.isVisible()) expect((await b.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  });
  test('buscar, abrir o aluno e trocar o treinador só com o teclado', async ({ page }) => {
    await login(page, 'admin@exemplo.test');
    await page.getByLabel('Buscar por nome').focus();
    await page.keyboard.type('aluno um');
    await expect(page.getByRole('row').locator('a')).toHaveCount(1);
    await page.getByRole('link', { name: 'Aluno Um Exemplo' }).focus();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('heading', { name: 'Aluno Um Exemplo' })).toBeVisible();
    const select = page.getByLabel('Treinador do aluno');
    await expect(select).toHaveValue('0190a000-0000-7000-8000-0000000000c1');
    await select.focus();
    await page.keyboard.type('Treinador Dois'); // seleciona pelo texto da opção
    await expect(select).toHaveValue('0190a000-0000-7000-8000-0000000000c2');
    await page.keyboard.press('Tab');
    await expect(page.getByRole('button', { name: 'Salvar vínculo' })).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page.getByText('Treinador: Treinador Dois Exemplo', { exact: true })).toBeVisible();
  });
});
