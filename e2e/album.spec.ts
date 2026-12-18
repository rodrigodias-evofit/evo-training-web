import { expect, test, type APIRequestContext, type Page } from '@playwright/test';

// HIST-ET-026: o treinador vê o álbum de evolução do aluno (rota 93, só dados da foto) e abre cada foto pelo link de 300 s
// (rotas 89 e 90, pelo /bff). Nenhuma imagem carrega antes do clique.
const MOCK = 'http://127.0.0.1:4317';
const PASSWORD = 'senha-de-teste-10';
const D1 = '0190a000-0000-7000-8000-0000000000d1';
const D2 = '0190a000-0000-7000-8000-0000000000d2';
const P = (n: number) => `0190a000-0000-7000-8000-000002600${String(n).padStart(3, '0')}`;
const control = (request: APIRequestContext, path: string, data: object = {}) => request.post(`${MOCK}/__test/${path}`, { data });
const consent = (request: APIRequestContext, kind: string, state: string, stale = false) => control(request, 'consent', { athleteId: D2, kind, state, stale });
const getLog = async (request: APIRequestContext, path: string) => (await (await request.get(`${MOCK}/__test/${path}`)).json()) as Array<{ route: string; photoId?: string; authorization?: boolean }>;
const overflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
test.beforeEach(async ({ request }) => { await control(request, 'reset'); });

async function login(page: Page, email = 'aluno@exemplo.test') { // este usuário falso é treinador
  await page.goto('/login');
  await page.getByLabel('E-mail').fill(email);
  await page.getByLabel('Senha', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await page.waitForURL(/\/athletes$/);
}
const openButtons = (page: Page) => page.getByRole('button', { name: /^Abrir foto/ });

test.describe('álbum do aluno na web', () => {
  test('a página do aluno leva ao álbum; sem a autorização do treinador a tela diz qual falta e que o treino não muda', async ({ page }) => {
    await login(page);
    await page.goto(`/athletes/${D2}`);
    await page.getByRole('link', { name: 'Álbum de evolução', exact: true }).click();
    await expect(page).toHaveURL(new RegExp(`/athletes/${D2}/album$`));
    await expect(page.getByRole('heading', { name: 'Álbum de evolução do aluno', level: 1 })).toBeVisible();
    const alert = page.locator('main').getByRole('alert');
    await expect(alert).toContainText('Falta a autorização do aluno: Álbum para o treinador.');
    await expect(alert).toContainText('O treino do aluno não muda.');
    await expect(openButtons(page)).toHaveCount(0);
  });

  test('com (c) e (d): lista dia e ângulo e nenhuma imagem nem link é pedido na carga da página', async ({ page, request }) => {
    await consent(request, 'album_coach', 'granted');
    const urls: string[] = [];
    page.on('request', (r) => urls.push(r.url()));
    await login(page);
    await page.goto(`/athletes/${D2}/album`);
    const dec = page.getByRole('list', { name: 'Fotos de 10/12/2026' });
    await expect(dec.getByRole('listitem')).toHaveCount(3);
    await expect(page.getByRole('list', { name: 'Fotos de 10/11/2026' }).getByRole('listitem')).toHaveCount(2);
    await expect(page.getByText('5 fotos')).toBeVisible();
    await expect(openButtons(page)).toHaveCount(5);
    await expect(page.getByRole('img')).toHaveCount(0);
    expect(urls.filter((u) => /\/photos\//.test(u))).toEqual([]); // zero chamadas à rota 89 e à 90
    expect((await getLog(request, 'meals-log')).filter((x) => x.route === 'link')).toEqual([]);
    expect(await getLog(request, 'album-log')).toHaveLength(1);
  });

  test('"Abrir foto" abre pelo /bff, vira blob:, sem Authorization na rota 90, sem cache, sem erro de CSP e sem chamada direta à API', async ({ page, request }) => {
    await consent(request, 'album_coach', 'granted');
    const csp: string[] = [];
    const consoleText: string[] = [];
    page.on('console', (m) => { consoleText.push(m.text()); if (/Content Security Policy|Refused to load/i.test(m.text())) csp.push(m.text()); });
    const urls: string[] = [];
    page.on('request', (r) => urls.push(r.url()));
    await login(page);
    await page.goto(`/athletes/${D2}/album`);
    const bytes = page.waitForResponse((r) => r.url().includes(`/bff/photos/${P(3)}/content?exp=`));
    await page.getByRole('button', { name: 'Abrir foto de frente de 10/12/2026' }).click();
    const img = page.getByRole('img', { name: 'Foto de frente de 10/12/2026' });
    await expect(img).toBeVisible();
    await expect.poll(() => img.evaluate((el: HTMLImageElement) => el.naturalWidth)).toBe(24);
    expect(await img.getAttribute('src')).toMatch(/^blob:/);
    expect((await bytes).headers()['cache-control']).toContain('no-store');
    expect(urls.some((u) => u.startsWith(MOCK))).toBe(false); // o navegador só fala com a web
    const log = await getLog(request, 'meals-log');
    expect(log.filter((x) => x.route === 'link')).toEqual([{ route: 'link', photoId: P(3) }]);
    expect(log.filter((x) => x.route === 'content')).toEqual([{ route: 'content', photoId: P(3), authorization: false }]);
    await expect(page.getByRole('img')).toHaveCount(1); // só a foto pedida abriu
    expect(csp).toEqual([]);
    expect(consoleText.join('\n')).not.toContain(P(3)); // nenhum id de foto no console
    await page.getByRole('button', { name: 'Fechar foto' }).click();
    await expect(img).toHaveCount(0);
  });

  test('link vencido no caminho: a tela pede outro e abre a foto', async ({ page, request }) => {
    await consent(request, 'album_coach', 'granted');
    await login(page);
    await page.goto(`/athletes/${D2}/album`);
    await control(request, 'meals-expire-next', { on: true });
    await page.getByRole('button', { name: 'Abrir foto de lado de 10/12/2026' }).click();
    await expect(page.getByRole('img', { name: 'Foto de lado de 10/12/2026' })).toBeVisible();
    expect((await getLog(request, 'meals-log')).map((x) => x.route)).toEqual(['link', 'content', 'link', 'content']);
  });

  test('revogação vale na hora: a foto deixa de abrir e a tela diz qual autorização falta; texto antigo também conta', async ({ page, request }) => {
    await consent(request, 'album_coach', 'granted');
    await login(page);
    await page.goto(`/athletes/${D2}/album`);
    await expect(openButtons(page)).toHaveCount(5);
    await consent(request, 'album_coach', 'revoked');
    await page.getByRole('button', { name: 'Abrir foto de costas de 10/12/2026' }).click();
    await expect(page.getByText('A foto não abre: falta a autorização do aluno: Álbum para o treinador.')).toBeVisible();
    await expect(page.getByRole('img')).toHaveCount(0);
    await page.reload();
    await expect(page.locator('main').getByRole('alert')).toContainText('Falta a autorização do aluno: Álbum para o treinador.');
    await expect(openButtons(page)).toHaveCount(0);
    await consent(request, 'album_coach', 'granted');
    await consent(request, 'album', 'granted', true);
    await page.reload();
    await expect(page.locator('main').getByRole('alert')).toContainText('Falta a autorização do aluno: Álbum de evolução.');
  });

  test('foto apagada pelo aluno depois da lista: avisa que não está mais disponível', async ({ page, request }) => {
    await consent(request, 'album_coach', 'granted');
    await login(page);
    await page.goto(`/athletes/${D2}/album`);
    await expect(openButtons(page)).toHaveCount(5); // a lista chega antes de o aluno apagar
    await control(request, 'album-delete', { photoId: P(1) });
    await page.getByRole('button', { name: 'Abrir foto de frente de 10/11/2026' }).click();
    await expect(page.getByText('A foto não está mais disponível.')).toBeVisible();
    await page.reload();
    await expect(openButtons(page)).toHaveCount(4);
  });

  test('administrador sem papel de treinador: sem o link na página do aluno e "sem permissão" na tela', async ({ page }) => {
    await login(page, 'admin@exemplo.test');
    await page.goto(`/athletes/${D2}`);
    await expect(page.getByRole('link', { name: 'Sessões de treino' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Álbum de evolução', exact: true })).toHaveCount(0);
    await page.goto(`/athletes/${D2}/album`);
    await expect(page.getByText('Você não tem acesso a esta tela.')).toBeVisible();
    await expect(openButtons(page)).toHaveCount(0);
  });

  test('treinador sem vínculo com o aluno: "Aluno não encontrado."', async ({ page }) => {
    await login(page);
    await page.goto(`/athletes/${D1}/album`);
    await expect(page.getByText('Aluno não encontrado.')).toBeVisible();
  });

  test('álbum vazio', async ({ page, request }) => {
    await consent(request, 'album_coach', 'granted');
    await control(request, 'album-clear', { athleteId: D2 });
    await login(page);
    await page.goto(`/athletes/${D2}/album`);
    await expect(page.getByText('O aluno ainda não guardou fotos no álbum.')).toBeVisible();
  });

  test('sem internet ao abrir a foto: avisa; com a rede de volta, a foto abre', async ({ page, request, context }) => {
    await consent(request, 'album_coach', 'granted');
    await login(page);
    await page.goto(`/athletes/${D2}/album`);
    await expect(openButtons(page)).toHaveCount(5);
    await context.setOffline(true);
    await page.getByRole('button', { name: 'Abrir foto de frente de 10/12/2026' }).click();
    await expect(page.getByText('Você está sem internet. A foto abre quando a conexão voltar.')).toBeVisible();
    await context.setOffline(false);
    await expect(openButtons(page)).toHaveCount(5); // a lista volta sozinha com a rede
    await page.getByRole('button', { name: 'Abrir foto de frente de 10/12/2026' }).click();
    await expect(page.getByRole('img', { name: 'Foto de frente de 10/12/2026' })).toBeVisible();
  });

  test('"Carregar mais fotos" traz a página seguinte', async ({ page, request }) => {
    await consent(request, 'album_coach', 'granted');
    await control(request, 'album-seed', { count: 60 });
    await login(page);
    await page.goto(`/athletes/${D2}/album`);
    await expect(openButtons(page)).toHaveCount(50);
    await page.getByRole('button', { name: 'Carregar mais fotos' }).click();
    await expect(openButtons(page)).toHaveCount(65);
    await expect(page.getByText('65 fotos')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Carregar mais fotos' })).toHaveCount(0);
  });

  test('360 px sem rolagem horizontal: com a foto aberta e com o aviso de autorização', async ({ page, request }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    await login(page);
    await page.goto(`/athletes/${D2}/album`);
    await expect(page.locator('main').getByRole('alert')).toBeVisible();
    expect(await overflow(page)).toBeLessThanOrEqual(0);
    await consent(request, 'album_coach', 'granted');
    await page.reload();
    await page.getByRole('button', { name: 'Abrir foto de frente de 10/12/2026' }).click();
    await expect(page.getByRole('img', { name: 'Foto de frente de 10/12/2026' })).toBeVisible();
    expect(await overflow(page)).toBeLessThanOrEqual(0);
  });
});
