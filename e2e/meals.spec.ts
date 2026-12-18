import { expect, test, type APIRequestContext, type Page } from '@playwright/test';

// HIST-ET-023: o treinador lê as refeições do aluno (rota 85) e abre a foto pelo link de 300 s (rotas 89 e 90, pelo /bff).
const MOCK = 'http://127.0.0.1:4317';
const PASSWORD = 'senha-de-teste-10';
const D2 = '0190a000-0000-7000-8000-0000000000d2';
const PHOTO = '0190a000-0000-7000-8000-000002310001';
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
const items = (page: Page) => page.getByRole('list', { name: 'Refeições do dia' }).getByRole('listitem');

test.describe('refeições do aluno na web', () => {
  test('a página do aluno leva às refeições: resumo só das confirmadas, "sem valor" e a refeição fora do resumo', async ({ page }) => {
    await login(page);
    await page.goto(`/athletes/${D2}`);
    await page.getByRole('link', { name: 'Refeições', exact: true }).click();
    await expect(page).toHaveURL(new RegExp(`/athletes/${D2}/meals$`));
    await expect(page.getByRole('heading', { name: 'Refeições do aluno', level: 1 })).toBeVisible();
    const card = page.locator('section', { has: page.getByRole('heading', { name: 'Resumo do dia' }) });
    await expect(card).toContainText('1.070');
    await expect(card).toContainText('125,5');
    await expect(card).toContainText('3 refeições confirmadas');
    await expect(card).toContainText('1 sem valor');
    await expect(items(page)).toHaveCount(4);
    await expect(items(page).nth(0)).toContainText('Café da manhã às 07:00');
    await expect(items(page).nth(2)).toContainText('Sem valor');
    await expect(items(page).nth(3)).toContainText('Não confirmada (fora do resumo)');
  });

  test('"Dia anterior" mostra a refeição das 23h30 no dia da equipe; "Hoje" volta', async ({ page }) => {
    await login(page);
    await page.goto(`/athletes/${D2}/meals`);
    await expect(items(page)).toHaveCount(4);
    await page.getByRole('button', { name: 'Dia anterior' }).click();
    await expect(items(page)).toHaveCount(1);
    await expect(items(page).first()).toContainText('Outra refeição às 23:30');
    await expect(items(page).first()).toContainText('Ceia da véspera');
    await page.getByRole('button', { name: 'Hoje' }).click();
    await expect(items(page)).toHaveCount(4);
  });

  test('a foto abre pelo /bff, sem Authorization na rota 90, sem erro de CSP e sem chamada direta à API', async ({ page, request }) => {
    const csp: string[] = [];
    page.on('console', (m) => { if (/Content Security Policy|Refused to load/i.test(m.text())) csp.push(m.text()); });
    const urls: string[] = [];
    page.on('request', (r) => urls.push(r.url()));
    await login(page);
    await page.goto(`/athletes/${D2}/meals`);
    await page.getByRole('button', { name: 'Ver foto: Almoço às 12:30' }).click();
    const img = page.getByRole('img', { name: 'Foto da refeição: Almoço às 12:30' });
    await expect(img).toBeVisible();
    await expect.poll(() => img.evaluate((el: HTMLImageElement) => el.naturalWidth)).toBe(24);
    expect(await img.getAttribute('src')).toMatch(/^blob:/);
    expect(urls.some((u) => u.includes(`/bff/photos/${PHOTO}/content?exp=`))).toBe(true);
    expect(urls.some((u) => u.startsWith(MOCK))).toBe(false); // o navegador só fala com a web
    const log = await (await request.get(`${MOCK}/__test/meals-log`)).json() as Array<{ route: string; authorization?: boolean }>;
    expect(log.filter((x) => x.route === 'link')).toHaveLength(1);
    expect(log.filter((x) => x.route === 'content')).toEqual([{ route: 'content', photoId: PHOTO, authorization: false }]);
    expect(csp).toEqual([]);
    await page.getByRole('button', { name: 'Esconder foto' }).click();
    await expect(img).toHaveCount(0);
  });

  test('link vencido no caminho: a tela pede outro e abre a foto', async ({ page, request }) => {
    await login(page);
    await page.goto(`/athletes/${D2}/meals`);
    await control(request, 'meals-expire-next', { on: true });
    await page.getByRole('button', { name: /Ver foto/ }).click();
    await expect(page.getByRole('img', { name: /Foto da refeição/ })).toBeVisible();
    const log = await (await request.get(`${MOCK}/__test/meals-log`)).json() as Array<{ route: string }>;
    expect(log.map((x) => x.route)).toEqual(['link', 'content', 'link', 'content']);
  });

  test('revogação vale na hora: a foto deixa de abrir e a lista diz qual autorização falta; o treino não muda', async ({ page, request }) => {
    await login(page);
    await page.goto(`/athletes/${D2}/meals`);
    await expect(items(page)).toHaveCount(4);
    await control(request, 'consent', { athleteId: D2, kind: 'health_diary', state: 'revoked' });
    await page.getByRole('button', { name: /Ver foto/ }).click();
    await expect(page.getByText('A foto não abre: falta a autorização do aluno: Diário de saúde.')).toBeVisible();
    await expect(page.getByRole('img', { name: /Foto da refeição/ })).toHaveCount(0);
    await page.reload();
    await expect(page.locator('main').getByRole('alert')).toContainText('Falta a autorização do aluno: Diário de saúde.');
    await expect(page.locator('main').getByRole('alert')).toContainText('O treino do aluno não muda.');
    await expect(page.getByText('Arroz, feijão, frango grelhado e salada')).toHaveCount(0);
    await control(request, 'consent', { athleteId: D2, kind: 'health', state: 'granted', stale: true });
    await page.reload();
    await expect(page.locator('main').getByRole('alert')).toContainText('Falta a autorização do aluno: Dados de saúde e Diário de saúde.');
  });

  test('foto apagada pelo aluno: a refeição fica sem foto', async ({ page, request }) => {
    await control(request, 'meals-delete-photo', { photoId: PHOTO });
    await login(page);
    await page.goto(`/athletes/${D2}/meals`);
    await expect(items(page)).toHaveCount(4);
    await expect(page.getByRole('button', { name: /Ver foto/ })).toHaveCount(0);
  });

  test('administrador sem papel de treinador: sem o link na página do aluno e "sem permissão" na tela', async ({ page }) => {
    await login(page, 'admin@exemplo.test');
    await page.goto(`/athletes/${D2}`);
    await expect(page.getByRole('link', { name: 'Sessões de treino' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Refeições', exact: true })).toHaveCount(0);
    await page.goto(`/athletes/${D2}/meals`);
    await expect(page.getByText('Você não tem acesso a esta tela.')).toBeVisible();
    await expect(page.getByText('Arroz, feijão, frango grelhado e salada')).toHaveCount(0);
  });

  test('sem internet ao trocar de dia: estado "sem internet"; com a rede de volta, a lista volta', async ({ page, context }) => {
    await login(page);
    await page.goto(`/athletes/${D2}/meals`);
    await expect(items(page)).toHaveCount(4);
    await context.setOffline(true);
    await page.getByRole('button', { name: 'Dia anterior' }).click();
    await expect(page.getByText('Você está sem internet.')).toBeVisible();
    await context.setOffline(false);
    await expect(items(page)).toHaveCount(1);
  });

  test('360 px sem rolagem horizontal, com a foto aberta', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    await login(page);
    await page.goto(`/athletes/${D2}/meals`);
    await page.getByRole('button', { name: /Ver foto/ }).click();
    await expect(page.getByRole('img', { name: /Foto da refeição/ })).toBeVisible();
    expect(await overflow(page)).toBeLessThanOrEqual(0);
    await page.getByRole('button', { name: 'Dia anterior' }).click();
    await expect(items(page)).toHaveCount(1);
    expect(await overflow(page)).toBeLessThanOrEqual(0);
  });
});
