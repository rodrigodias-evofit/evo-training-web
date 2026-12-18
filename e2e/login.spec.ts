import { expect, test, type APIRequestContext, type Page } from '@playwright/test';

const EMAIL = 'aluno@exemplo.test';
const MOCK = 'http://127.0.0.1:4317';
const PASSWORD = 'senha-de-teste-10';
const SESSION = '__Host-evo_session'; // nome do cookie em produção (`next start`)

const control = (request: APIRequestContext, path: string, data: object = {}) => request.post(`${MOCK}/__test/${path}`, { data });
test.beforeEach(async ({ request }) => { await control(request, 'reset'); });

async function login(page: Page, email = EMAIL, enters = email !== 'bloqueado@exemplo.test') {
  await page.goto('/login');
  await page.getByLabel('E-mail').fill(email);
  await page.getByLabel('Senha', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Entrar' }).click();
  if (enters) await page.waitForURL(/\/(athletes|privacy\/terms)$/);
}
const overflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

test('/athletes sem cookie redireciona para /login', async ({ page }) => {
  await page.goto('/athletes');
  await expect(page).toHaveURL(/\/login$/);
});

test('respostas levam os cabeçalhos de segurança e não levam X-Powered-By', async ({ request }) => {
  const res = await request.get('/login');
  const h = res.headers();
  expect(h['content-security-policy']).toContain("default-src 'self'");
  expect(h['content-security-policy']).toMatch(/script-src 'self' 'nonce-/);
  expect(h['content-security-policy']).not.toContain('unsafe-');
  expect(h['strict-transport-security']).toContain('max-age=63072000');
  expect(h['x-content-type-options']).toBe('nosniff');
  expect(h['referrer-policy']).toBe('strict-origin-when-cross-origin');
  expect(h['permissions-policy']).toContain('camera=()');
  expect(h['x-powered-by']).toBeUndefined();
});

test('login correto entra no layout, cookie HttpOnly e token fora do JavaScript', async ({ page, context }) => {
  const errors: string[] = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto('/login');
  await page.getByLabel('E-mail').fill(EMAIL);
  await page.getByLabel('Senha', { exact: true }).fill('senha-de-teste-10');
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page).toHaveURL(/\/athletes$/);
  await expect(page.getByRole('heading', { name: 'Alunos' })).toBeVisible();
  // `next start` roda em produção: o cookie é __Host-evo_session, com Secure (o Chromium aceita Secure em 127.0.0.1).
  const cookie = (await context.cookies()).find((c) => c.name === SESSION);
  expect(cookie).toMatchObject({ httpOnly: true, sameSite: 'Lax', path: '/', secure: true, domain: '127.0.0.1' });
  expect(cookie!.expires - Date.now() / 1000).toBeGreaterThan(2_591_000);
  expect(await page.evaluate(() => document.cookie)).not.toContain('evo_session');
  expect((await context.cookies()).find((c) => c.name === 'evo_session')).toBeUndefined(); // o nome antigo não é gravado em produção
  expect(await page.content()).not.toContain('token-falso-de-teste');
  expect(await page.evaluate(() => JSON.stringify({ ...localStorage }) + JSON.stringify({ ...sessionStorage }))).not.toContain('token-falso');
  expect(errors).toEqual([]);
});

test('senha errada mostra o erro e mantém o e-mail', async ({ page }) => {
  await page.goto('/login');
  await page.getByLabel('E-mail').fill(EMAIL);
  await page.getByLabel('Senha', { exact: true }).fill('errada');
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page.getByText('E-mail ou senha incorretos.')).toBeVisible();
  await expect(page.locator('form [role="alert"]')).toHaveText('E-mail ou senha incorretos.');
  await expect(page.getByLabel('E-mail')).toHaveValue(EMAIL);
  await expect(page).toHaveURL(/\/login$/);
});

test('BFF recusa outra origem e exige sessão', async ({ request }) => {
  const cross = await request.get('/bff/athletes', { headers: { 'sec-fetch-site': 'cross-site' } });
  expect(cross.status()).toBe(403);
  const noSession = await request.get('/bff/athletes', { headers: { 'sec-fetch-site': 'same-origin' } });
  expect(noSession.status()).toBe(401);
});

test.describe('360 px e teclado', () => {
  test.use({ viewport: { width: 360, height: 740 } });
  test('login sem rolagem horizontal e com alvos de 44 px', async ({ page }) => {
    await page.goto('/login');
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(0);
    for (const loc of [page.getByLabel('E-mail'), page.getByLabel('Senha', { exact: true }), page.getByRole('button', { name: 'Entrar' })]) {
      const box = await loc.boundingBox();
      expect(box!.height).toBeGreaterThanOrEqual(44);
    }
  });
  test('login só com teclado', async ({ page }) => {
    await page.goto('/login');
    await page.keyboard.press('Tab'); // link "Pular para o conteúdo"
    await expect(page.getByRole('link', { name: 'Pular para o conteúdo' })).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(page.getByLabel('E-mail')).toBeFocused();
    await page.keyboard.type(EMAIL);
    await page.keyboard.press('Tab');
    await expect(page.getByLabel('Senha', { exact: true })).toBeFocused();
    await page.keyboard.type('senha-de-teste-10');
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/\/athletes$/);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(0);
  });
});

test('bloqueio: mesma mensagem de senha errada, mais o tempo de espera', async ({ page }) => {
  await login(page, 'bloqueado@exemplo.test');
  await expect(page.locator('form [role="alert"]')).toHaveText('E-mail ou senha incorretos. Tente de novo em 15 minutos.');
  await expect(page.getByLabel('E-mail')).toHaveValue('bloqueado@exemplo.test');
});

test('termo pendente: só a tela de termos, aceite libera o sistema', async ({ page }) => {
  await login(page, 'termos@exemplo.test');
  await expect(page).toHaveURL(/\/privacy\/terms$/);
  await expect(page.getByRole('link', { name: 'Alunos' })).toHaveCount(0);
  for (const path of ['/athletes', '/privacy/security']) {
    await page.goto(path);
    await expect(page).toHaveURL(/\/privacy\/terms$/);
  }
  const go = page.getByRole('button', { name: 'Continuar' });
  await expect(go).toBeDisabled();
  await expect(page.getByText('Termos de uso de exemplo, versão 1.')).toBeVisible();
  for (const box of await page.getByRole('checkbox').all()) await box.check();
  await expect(go).toBeEnabled();
  await go.click();
  await expect(page).toHaveURL(/\/athletes$/);
  await expect(page.getByRole('link', { name: 'Alunos' })).toBeVisible();
});

test('aparelhos: lista, encerra um, encerra os outros e mostra o vazio', async ({ page }) => {
  await login(page);
  await page.getByRole('link', { name: 'Segurança' }).click();
  await expect(page).toHaveURL(/\/privacy\/security$/);
  await expect(page.getByRole('heading', { name: 'Aparelhos' })).toBeVisible();
  await expect(page.getByText('Este aparelho')).toBeVisible();
  await expect(page.getByText('Celular Exemplo')).toBeVisible();
  await page.getByRole('button', { name: 'Encerrar a sessão em Celular Exemplo' }).click();
  await expect(page.getByText('Celular Exemplo')).toHaveCount(0);
  await expect(page.getByText('Notebook Exemplo')).toBeVisible();
  await page.getByRole('button', { name: 'Encerrar todas as outras' }).click();
  await expect(page.getByText('Nenhum outro aparelho com sessão aberta.')).toBeVisible();
});

test('sair apaga o cookie e volta ao login', async ({ page, context }) => {
  await login(page);
  await page.getByRole('button', { name: 'Sair' }).click();
  await expect(page).toHaveURL(/\/login$/);
  expect((await context.cookies()).find((c) => c.name === SESSION)).toBeUndefined();
  await page.goto('/athletes');
  await expect(page).toHaveURL(/\/login$/);
});

test('sair apaga o cookie mesmo com a API fora do ar', async ({ page, context, request }) => {
  await login(page);
  await control(request, 'outage', { on: true });
  await page.getByRole('button', { name: 'Sair' }).click();
  await expect(page).toHaveURL(/\/login$/);
  expect((await context.cookies()).find((c) => c.name === SESSION)).toBeUndefined();
});

test('API fora do ar: o layout mostra o erro com "Tentar de novo" e o conteúdo não aparece', async ({ page, request }) => {
  await login(page);
  await control(request, 'outage', { on: true });
  await page.goto('/athletes');
  await expect(page.getByText('Não foi possível concluir. Tente de novo.')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Alunos' })).toHaveCount(0);
  await control(request, 'outage', { on: false });
  await page.getByRole('button', { name: 'Tentar de novo' }).click();
  await expect(page.getByRole('heading', { name: 'Alunos' })).toBeVisible();
});

test('sessão revogada: vai ao login com a mensagem, apaga o cookie e não entra em laço', async ({ page, context, request }) => {
  await login(page);
  await expect(page).toHaveURL(/\/athletes$/);
  // Sai da tela antes de revogar: com /athletes aberta, a própria tela também vai ao login e cancela o goto (corrida).
  // O caso da tela aberta é o teste seguinte.
  await page.goto('about:blank');
  await control(request, 'revoke');
  await page.goto('/athletes');
  await expect(page).toHaveURL(/\/login\?motivo=revogada$/);
  await expect(page.getByRole('status')).toHaveText('Sua sessão foi encerrada. Entre de novo.');
  expect((await context.cookies()).find((c) => c.name === SESSION)).toBeUndefined();
  await page.goto('/privacy/security');
  await expect(page).toHaveURL(/\/login$/);
});

test('sessão revogada com a tela de aparelhos aberta leva ao login', async ({ page, request }) => {
  await login(page);
  await page.goto('/privacy/security');
  await expect(page.getByText('Celular Exemplo')).toBeVisible();
  await control(request, 'revoke');
  await page.getByRole('button', { name: 'Encerrar a sessão em Celular Exemplo' }).click();
  await expect(page).toHaveURL(/\/login\?motivo=revogada$/);
});

test('cookie antigo não impede de abrir o login (sem laço)', async ({ page, context }) => {
  await context.addCookies([{ name: SESSION, value: 'velho', domain: '127.0.0.1', path: '/', secure: true, httpOnly: true, sameSite: 'Lax' }]);
  const res = await page.goto('/login');
  expect(res!.status()).toBe(200);
  await expect(page.getByRole('heading', { name: 'Entrar' })).toBeVisible();
});

test('só quem tem aparelho outro vê o botão de encerrar todas; sem outros mostra o vazio', async ({ page }) => {
  await login(page, 'solo@exemplo.test');
  await page.goto('/privacy/security');
  await expect(page.getByText('Nenhum outro aparelho com sessão aberta.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Encerrar todas as outras' })).toHaveCount(0);
});

test.describe('telas novas em 360 px e só com teclado', () => {
  test.use({ viewport: { width: 360, height: 740 } });
  test('termos: sem rolagem horizontal e aceite só com teclado', async ({ page }) => {
    await login(page, 'termos@exemplo.test');
    await expect(page).toHaveURL(/\/privacy\/terms$/);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
    const terms = page.getByRole('checkbox');
    await expect(terms).toHaveCount(2);
    for (const box of await terms.all()) {
      await box.focus();
      await page.keyboard.press('Space');
      await expect(box).toBeChecked();
    }
    const go = page.getByRole('button', { name: 'Continuar' });
    await go.focus();
    expect((await go.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/\/athletes$/);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
  });
  test('aparelhos: sem rolagem horizontal, menu vertical, botões de 44 px e encerrar só com teclado', async ({ page }) => {
    await login(page);
    await expect(page.getByRole('link', { name: 'Segurança' })).toBeVisible();
    const a = (await page.getByRole('link', { name: 'Alunos' }).boundingBox())!;
    const b = (await page.getByRole('link', { name: 'Segurança' }).boundingBox())!;
    expect(b.y).toBeGreaterThan(a.y); // lista vertical
    await page.getByRole('link', { name: 'Segurança' }).click();
    await expect(page.getByText('Celular Exemplo')).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
    expect(await overflow(page)).toBeLessThanOrEqual(0);
    for (const btn of await page.getByRole('button').all()) expect((await btn.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    await page.getByRole('button', { name: 'Encerrar a sessão em Celular Exemplo' }).focus();
    await page.keyboard.press('Enter');
    await expect(page.getByText('Celular Exemplo')).toHaveCount(0);
  });
  test('login com aviso de bloqueio cabe em 360 px', async ({ page }) => {
    await login(page, 'bloqueado@exemplo.test');
    await expect(page.locator('form [role="alert"]')).toContainText('15 minutos');
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
  });
});
