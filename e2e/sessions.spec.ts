import { expect, test, type APIRequestContext, type Page } from '@playwright/test';

const MOCK = 'http://127.0.0.1:4317';
const PASSWORD = 'senha-de-teste-10';
const D2 = '0190a000-0000-7000-8000-0000000000d2';
const D4 = '0190a000-0000-7000-8000-0000000000d4';
const control = (request: APIRequestContext, path: string, data: object = {}) => request.post(`${MOCK}/__test/${path}`, { data });
const overflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
test.beforeEach(async ({ request }) => { await control(request, 'reset'); });

async function login(page: Page, email = 'aluno@exemplo.test') { // este usuário falso é treinador
  await page.goto('/login');
  await page.getByLabel('E-mail').fill(email);
  await page.getByLabel('Senha', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await page.waitForURL(/\/athletes$/);
}
const dataRows = (page: Page) => page.getByRole('row').filter({ has: page.getByRole('cell') });

test.describe('sessões do aluno', () => {
  test('a ficha do aluno leva às sessões; a lista traz o selo só na sessão feita na versão anterior', async ({ page }) => {
    await login(page);
    await page.goto(`/athletes/${D2}`);
    await page.getByRole('link', { name: 'Sessões de treino' }).click();
    await expect(page).toHaveURL(new RegExp(`/athletes/${D2}/sessions$`));
    await expect(dataRows(page)).toHaveCount(3);
    await expect(dataRows(page).first()).toContainText('Finalizada');
    await expect(dataRows(page).nth(1)).toContainText('Não finalizada');
    await expect(page.getByRole('link', { name: 'Criar treino' })).toHaveAttribute('href', `/athletes/${D2}/new-week`);
    await expect(dataRows(page).first()).toContainText('Feito na versão anterior');
    await expect(dataRows(page).nth(1)).not.toContainText('Feito na versão anterior');
  });
  test('o detalhe mostra as séries por exercício, a anotação do aluno e o selo com o texto', async ({ page }) => {
    await login(page);
    await page.goto(`/athletes/${D2}/sessions`);
    await dataRows(page).first().getByRole('link').click();
    await expect(page.getByRole('heading', { name: 'Anotação do aluno' })).toBeVisible();
    await expect(page.getByText('Cansada no fim do treino.')).toBeVisible();
    await expect(page.getByText('O aluno treinou numa versão que foi republicada depois.')).toBeVisible();
    await expect(page.getByRole('table', { name: 'Séries de Agachamento costas' })).toBeVisible();
    await expect(page.getByRole('table', { name: 'Séries de Flexão de braço' })).toBeVisible();
    await page.getByRole('link', { name: 'Voltar para as sessões' }).click();
    await expect(dataRows(page)).toHaveCount(3);
  });
  test('"Carregar mais" traz a segunda página', async ({ page, request }) => {
    await control(request, 'seed-sessions', { athleteId: D2, count: 60 });
    await login(page);
    await page.goto(`/athletes/${D2}/sessions`);
    await expect(dataRows(page)).toHaveCount(3);
    await page.getByRole('checkbox', { name: /Mostrar também as sessões abertas/ }).check();
    await expect(dataRows(page)).toHaveCount(30);
    await page.getByRole('button', { name: 'Carregar mais' }).click();
    await expect(dataRows(page)).toHaveCount(60);
    await page.getByRole('button', { name: 'Carregar mais' }).click();
    await expect(dataRows(page)).toHaveCount(63);
    await expect(page.getByRole('button', { name: 'Carregar mais' })).toHaveCount(0);
  });
  test('aluno sem sessão: estado vazio; 360 px sem rolagem horizontal', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    await login(page, 'admin@exemplo.test');
    await page.goto(`/athletes/${D4}/sessions`);
    await expect(page.getByText('Este aluno ainda não enviou nenhuma sessão.')).toBeVisible();
    await page.goto(`/athletes/${D2}/sessions`);
    await expect(page.getByText('Feito na versão anterior')).toBeVisible();
    expect(await overflow(page)).toBeLessThanOrEqual(0);
  });
});

test.describe('fila de alertas de dor', () => {
  const rows = (page: Page) => page.getByRole('table', { name: 'Alertas de dor não vistos' }).getByRole('row').filter({ has: page.getByRole('cell') });
  test('o menu leva à fila; ela traz só alunos com autorização em vigor e nunca fala em lesão', async ({ page }) => {
    await login(page);
    await page.getByRole('navigation', { name: 'Navegação principal' }).getByRole('link', { name: 'Alertas de dor' }).click();
    await expect(page).toHaveURL(/\/pain-alerts$/);
    await expect(rows(page)).toHaveCount(2); // o aluno com autorização revogada fica fora
    await expect(rows(page).first()).toContainText('Dor ao descer.');
    await expect(rows(page).first()).toContainText('Agachamento costas');
    await expect(rows(page).nth(1)).toContainText('Sem anotação.');
    expect(await page.locator('main, body').first().innerText()).not.toMatch(/les[ãa]o/i);
  });
  test('"Marcar como visto" tira o item da fila e ele não volta depois de recarregar', async ({ page }) => {
    await login(page);
    await page.goto('/pain-alerts');
    await rows(page).first().getByRole('button', { name: /Marcar como visto/ }).click();
    await expect(rows(page)).toHaveCount(1);
    await page.reload();
    await expect(rows(page)).toHaveCount(1);
    await rows(page).first().getByRole('button', { name: /Marcar como visto/ }).click();
    await expect(page.getByText('Nenhum alerta de dor.')).toBeVisible();
  });
  test('rota 68 com erro: o item volta e a tela avisa', async ({ page, request }) => {
    await login(page);
    await page.goto('/pain-alerts');
    await expect(rows(page)).toHaveCount(2);
    await control(request, 'pain-fail-next', { on: true });
    await rows(page).first().getByRole('button', { name: /Marcar como visto/ }).click();
    await expect(page.getByText('Não foi possível marcar como visto. O alerta voltou para a fila.')).toBeVisible();
    await expect(rows(page)).toHaveCount(2);
  });
  test('autorização revogada entre a leitura e o clique: o item fica e a tela pede a autorização de saúde', async ({ page, request }) => {
    await login(page);
    await page.goto('/pain-alerts');
    await expect(rows(page)).toHaveCount(2);
    await control(request, 'consent', { athleteId: D2, kind: 'health', state: 'revoked' });
    await rows(page).first().getByRole('button', { name: /Marcar como visto/ }).click();
    await expect(page.getByText('Para continuar, ative a autorização: Dados de saúde.')).toBeVisible();
    await expect(rows(page)).toHaveCount(2);
    await page.getByRole('button', { name: 'Ver autorização' }).click();
    await page.waitForURL(new RegExp(`/athletes/${D2}$`));
  });
  test('muitos alertas: "Carregar mais"; 360 px sem rolagem horizontal', async ({ page, request }) => {
    await control(request, 'seed-alerts', { athleteId: D2, count: 40 });
    await page.setViewportSize({ width: 360, height: 740 });
    await login(page);
    await page.goto('/pain-alerts');
    await expect(rows(page)).toHaveCount(30);
    expect(await overflow(page)).toBeLessThanOrEqual(0);
    await page.getByRole('button', { name: 'Carregar mais' }).click();
    await expect(rows(page)).toHaveCount(42);
  });
});
