import { expect, test, type APIRequestContext, type Page } from '@playwright/test';

const MOCK = 'http://127.0.0.1:4317';
const PASSWORD = 'senha-de-teste-10';
const control = (request: APIRequestContext, path: string, data: object = {}) => request.post(`${MOCK}/__test/${path}`, { data });
const overflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
const D1 = '0190a000-0000-7000-8000-0000000000d1'; // texto de saúde desatualizado; treinador "aluno@" não é o dele
const D2 = '0190a000-0000-7000-8000-0000000000d2'; // saúde ativa
const D3 = '0190a000-0000-7000-8000-0000000000d3'; // saúde revogada
const NOTE = 'Sem esta autorização o sistema não conhece lesão. Confirme as restrições direto com o aluno.';
const NAMES = ['Dados de saúde', 'Diário de saúde', 'Análise de refeição por IA', 'Álbum de evolução', 'Álbum para o treinador', 'Estimativa de gordura'];
test.beforeEach(async ({ request }) => { await control(request, 'reset'); });

async function login(page: Page, email: string) {
  await page.goto('/login');
  await page.getByLabel('E-mail').fill(email);
  await page.getByLabel('Senha', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await page.waitForURL(/\/athletes$/);
}
const rows = (page: Page) => page.getByRole('list', { name: 'Autorizações do aluno' }).getByRole('listitem');

test.describe('autorizações na ficha do aluno', () => {
  test('o treinador vê as seis linhas com o estado e nenhum dado de saúde; só a saúde ativa não mostra a nota', async ({ page }) => {
    await login(page, 'aluno@exemplo.test'); // treinador de Bruna (D2) e Carlos (D3)
    await page.goto(`/athletes/${D2}`);
    await expect(rows(page)).toHaveCount(6);
    for (const [i, name] of NAMES.entries()) await expect(rows(page).nth(i)).toContainText(name);
    await expect(rows(page).nth(0)).toContainText('Ativa');
    await expect(rows(page).nth(1)).toContainText('Ativa');
    await expect(rows(page).nth(2)).toContainText('Ainda não respondeu');
    await expect(rows(page).nth(4)).toContainText('Recusada');
    await expect(page.getByText(NOTE)).toHaveCount(0);
    await expect(rows(page).nth(5)).toContainText('Função ainda não disponível.'); // chave geral desligada, como a API confirmou
    for (const word of ['kg', 'Nota:', 'foto']) await expect(page.locator('main')).not.toContainText(word);
  });
  test('saúde revogada mostra a nota e não diz se há lesão; o estado muda quando o aluno decide (próxima leitura)', async ({ page, request }) => {
    await login(page, 'aluno@exemplo.test');
    await page.goto(`/athletes/${D3}`);
    await expect(rows(page).nth(0)).toContainText('Revogada');
    await expect(page.getByText(NOTE)).toBeVisible();
    await expect(page.locator('main')).not.toContainText(/há lesão|tem lesão/i);
    await control(request, 'consent', { athleteId: D3, kind: 'health', state: 'granted' });
    await page.reload();
    await expect(rows(page).nth(0)).toContainText('Ativa');
    await expect(page.getByText(NOTE)).toHaveCount(0);
  });
  test('texto desatualizado aparece como etiqueta e a nota continua valendo (o administrador vê o mesmo, só estados)', async ({ page }) => {
    await login(page, 'admin@exemplo.test');
    await page.goto(`/athletes/${D1}`);
    await expect(rows(page).nth(0)).toContainText('Texto desatualizado');
    await expect(page.getByText(NOTE)).toBeVisible();
    await expect(page.getByRole('button', { name: /Ativar|Revogar/ })).toHaveCount(0);
  });
  test('treinador não vinculado vê "sem permissão" e nenhuma linha', async ({ page }) => {
    await login(page, 'aluno@exemplo.test');
    await page.goto(`/athletes/${D1}`);
    await expect(page.getByText('Você não tem acesso a esta tela.')).toBeVisible();
    await expect(page.getByRole('list', { name: 'Autorizações do aluno' })).toHaveCount(0);
  });
  test('erro e sem internet mostram o estado e não as linhas', async ({ page, request }) => {
    await login(page, 'aluno@exemplo.test');
    await control(request, 'outage', { on: true });
    await page.goto(`/athletes/${D2}`);
    await expect(page.getByText('Não foi possível concluir. Tente de novo.')).toBeVisible();
    await expect(page.getByRole('list', { name: 'Autorizações do aluno' })).toHaveCount(0);
    await control(request, 'outage', { on: false });
    await page.getByRole('button', { name: 'Tentar de novo' }).click();
    await expect(rows(page)).toHaveCount(6);
  });
  test('a página não usa o atributo style e não viola a CSP', async ({ page }) => {
    const errors: string[] = [];
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
    await login(page, 'aluno@exemplo.test');
    await page.goto(`/athletes/${D2}`);
    await expect(rows(page)).toHaveCount(6);
    expect(await page.locator('main [style]').count()).toBe(0);
    expect(errors.filter((e) => /Content Security Policy|CSP/i.test(e))).toEqual([]);
  });
});

test.describe('360 px e só com teclado', () => {
  test.use({ viewport: { width: 360, height: 740 } });
  test('a seção cabe sem rolagem horizontal', async ({ page }) => {
    await login(page, 'aluno@exemplo.test');
    await page.goto(`/athletes/${D3}`);
    await expect(rows(page)).toHaveCount(6);
    await page.waitForLoadState('networkidle');
    expect(await overflow(page)).toBeLessThanOrEqual(0);
  });
  test('o link "Ficha" abre com Enter, depois de chegar nele só com Tab', async ({ page }) => {
    await login(page, 'aluno@exemplo.test');
    await page.goto(`/athletes/${D2}`);
    await expect(rows(page)).toHaveCount(6);
    const link = page.getByRole('link', { name: 'Ficha', exact: true });
    for (let i = 0; i < 30 && !(await link.evaluate((el) => el === document.activeElement)); i += 1) await page.keyboard.press('Tab');
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(new RegExp(`/athletes/${D2}/profile$`));
    await expect(page.getByRole('heading', { name: 'Ficha do aluno' })).toBeVisible();
  });
});
