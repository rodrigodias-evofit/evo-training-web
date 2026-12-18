import { expect, test, type APIRequestContext, type Page, type Route } from '@playwright/test';

// HIST-ET-025: o treinador lê as medidas do aluno (rota 92): gráfico SVG, tabela por data e diferenças (RF-9.2, L-52).
const MOCK = 'http://127.0.0.1:4317';
const PASSWORD = 'senha-de-teste-10';
const D1 = '0190a000-0000-7000-8000-0000000000d1'; // de outro treinador
const D2 = '0190a000-0000-7000-8000-0000000000d2';
const MEASUREMENTS_URL = /\/bff\/athletes\/[^/]+\/measurements/;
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
const summary = (page: Page) => page.locator('section', { has: page.getByRole('heading', { name: 'Último registro' }) });
const tableRows = (page: Page) => page.getByRole('region', { name: /Tabela de medidas por data/ }).getByRole('row');

test.describe('medidas do aluno na web', () => {
  test('a página do aluno leva às medidas: último registro, diferenças, gráfico e tabela; sem CSP e sem valor no console', async ({ page }) => {
    const consoleText: string[] = [];
    page.on('console', (m) => consoleText.push(m.text()));
    const urls: string[] = [];
    page.on('request', (r) => urls.push(r.url()));
    await login(page);
    await page.goto(`/athletes/${D2}`);
    await page.getByRole('link', { name: 'Medidas', exact: true }).click();
    await expect(page).toHaveURL(new RegExp(`/athletes/${D2}/measurements$`));
    await expect(page.getByRole('heading', { name: 'Medidas do aluno', level: 1 })).toBeVisible();
    await expect(summary(page)).toContainText('78,1 kg em 15/11/2026');
    await expect(summary(page)).toContainText('-1,5 kg desde o primeiro registro (79,6 kg em 01/11/2026)');
    await expect(summary(page)).toContainText('-0,8 kg desde o último registro (78,9 kg em 08/11/2026)');
    const chart = page.getByRole('img', { name: 'Gráfico de Peso: 3 registros, de 01/11/2026 a 15/11/2026' });
    await expect(chart).toBeVisible();
    expect(await chart.evaluate((el) => [...el.querySelectorAll('circle')].map((c) => Number(c.getAttribute('cx'))))).toEqual([24, 160, 296]);
    await expect(tableRows(page)).toHaveCount(4);
    await expect(tableRows(page).nth(1)).toContainText('15/11/2026');
    expect(urls.some((u) => u.startsWith(MOCK))).toBe(false); // o navegador só fala com a web
    expect(consoleText.filter((t) => /Content Security Policy|Refused to/i.test(t))).toEqual([]);
    for (const v of ['78,1', '78.1', '79,6', '79.6']) expect(consoleText.join('\n')).not.toContain(v);
  });

  test('trocar a medida: cintura com -1,0 cm; coxa com 1 registro mostra a instrução, sem gráfico', async ({ page }) => {
    await login(page);
    await page.goto(`/athletes/${D2}/measurements`);
    await expect(summary(page)).toBeVisible();
    await page.getByLabel('Medida', { exact: true }).selectOption({ label: 'Cintura' });
    await expect(summary(page)).toContainText('-1,0 cm desde o primeiro registro (82,0 cm em 08/11/2026)');
    await expect(page.getByRole('img', { name: 'Gráfico de Cintura: 2 registros, de 08/11/2026 a 15/11/2026' })).toBeVisible();
    await page.getByLabel('Medida', { exact: true }).selectOption({ label: 'Coxa' });
    await expect(page.getByText('Registre pelo menos duas medidas para ver o gráfico.')).toBeVisible();
    await expect(page.getByRole('img', { name: /Gráfico/ })).toHaveCount(0);
    await expect(tableRows(page).nth(1)).toContainText('55,0'); // a tabela continua com o valor
  });

  test('120 medidas: a tela lê as duas páginas (limit 100) e mostra todas as datas', async ({ page, request }) => {
    await control(request, 'measurements-bulk', { count: 120 });
    await login(page);
    await page.goto(`/athletes/${D2}/measurements`);
    await expect(tableRows(page)).toHaveCount(121); // cabeçalho e 120 datas
    const log = await (await request.get(`${MOCK}/__test/measurements-log`)).json() as Array<{ athleteId: string; limit: number; cursor: boolean }>;
    expect(log).toEqual([{ athleteId: D2, limit: 100, cursor: false }, { athleteId: D2, limit: 100, cursor: true }]);
  });

  test('sem medidas: estado vazio', async ({ page, request }) => {
    await control(request, 'measurements-clear', { athleteId: D2 });
    await login(page);
    await page.goto(`/athletes/${D2}/measurements`);
    await expect(page.getByText('O aluno ainda não registrou medidas.')).toBeVisible();
    await expect(page.getByRole('table')).toHaveCount(0);
  });

  test('revogação vale na próxima leitura e texto antigo não autoriza: a tela diz qual autorização falta', async ({ page, request }) => {
    await login(page);
    await page.goto(`/athletes/${D2}/measurements`);
    await expect(summary(page)).toBeVisible();
    await control(request, 'consent', { athleteId: D2, kind: 'health_diary', state: 'revoked' });
    await page.reload();
    const alert = page.locator('main').getByRole('alert');
    await expect(alert).toContainText('Falta a autorização do aluno: Diário de saúde.');
    await expect(alert).toContainText('O treino do aluno não muda.');
    await expect(page.getByText('78,1')).toHaveCount(0);
    await control(request, 'consent', { athleteId: D2, kind: 'health_diary', state: 'granted', stale: true }); // texto antigo
    await page.reload();
    await expect(alert).toContainText('Falta a autorização do aluno: Diário de saúde.');
    await control(request, 'consent', { athleteId: D2, kind: 'health', state: 'granted', stale: true });
    await page.reload();
    await expect(alert).toContainText('Falta a autorização do aluno: Dados de saúde e Diário de saúde.');
    await control(request, 'consent', { athleteId: D2, kind: 'health', state: 'granted' });
    await control(request, 'consent', { athleteId: D2, kind: 'health_diary', state: 'granted' }); // novo aceite
    await page.reload();
    await expect(summary(page)).toContainText('78,1 kg');
  });

  test('administrador sem papel de treinador: sem o link na página do aluno e "sem permissão" na tela', async ({ page }) => {
    await login(page, 'admin@exemplo.test');
    await page.goto(`/athletes/${D2}`);
    await expect(page.getByRole('link', { name: 'Sessões de treino' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Medidas', exact: true })).toHaveCount(0);
    await page.goto(`/athletes/${D2}/measurements`);
    await expect(page.getByText('Você não tem acesso a esta tela.')).toBeVisible();
    await expect(page.getByText('78,1')).toHaveCount(0);
  });

  test('treinador sem vínculo com o aluno: "não encontrado", sem valores', async ({ page }) => {
    await login(page);
    await page.goto(`/athletes/${D1}/measurements`);
    await expect(page.getByText('Aluno não encontrado.')).toBeVisible();
    await expect(page.getByText('Você só vê as medidas dos alunos vinculados a você.')).toBeVisible();
    await expect(page.getByRole('table')).toHaveCount(0);
  });

  test('sem internet: estado "sem internet"; com a rede de volta, as medidas aparecem', async ({ page, context }) => {
    await login(page);
    let hold: (r: Route) => void = () => {};
    const held = new Promise<Route>((resolve) => { hold = resolve; });
    await page.route(MEASUREMENTS_URL, (route) => hold(route));
    await page.goto(`/athletes/${D2}/measurements`);
    const route = await held;
    await context.setOffline(true);
    await route.abort('internetdisconnected');
    await expect(page.getByText('Você está sem internet.')).toBeVisible();
    await page.unroute(MEASUREMENTS_URL);
    await context.setOffline(false);
    await expect(summary(page)).toContainText('78,1 kg em 15/11/2026');
  });

  test('360 px: a página não rola de lado; a tabela rola dentro do próprio contêiner', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    await login(page);
    await page.goto(`/athletes/${D2}/measurements`);
    await expect(summary(page)).toBeVisible();
    expect(await overflow(page)).toBeLessThanOrEqual(0);
    const region = page.getByRole('region', { name: /Tabela de medidas por data/ });
    expect(await region.evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(true);
    const chartBox = await page.getByRole('img', { name: /Gráfico de Peso/ }).boundingBox();
    expect(chartBox!.width).toBeLessThanOrEqual(360);
    await page.getByLabel('Medida', { exact: true }).selectOption({ label: 'Coxa' });
    await expect(page.getByText('Registre pelo menos duas medidas para ver o gráfico.')).toBeVisible();
    expect(await overflow(page)).toBeLessThanOrEqual(0);
  });
});
