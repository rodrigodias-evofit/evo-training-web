import { expect, test } from '@playwright/test';

const EMAIL = 'aluno@exemplo.test';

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
  await page.getByLabel('Senha').fill('senha-de-teste-10');
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page).toHaveURL(/\/athletes$/);
  await expect(page.getByRole('heading', { name: 'Atletas' })).toBeVisible();
  const cookie = (await context.cookies()).find((c) => c.name === 'evo_session');
  expect(cookie).toMatchObject({ httpOnly: true, sameSite: 'Lax', path: '/', secure: false });
  expect(cookie!.expires - Date.now() / 1000).toBeGreaterThan(2_591_000);
  expect(await page.evaluate(() => document.cookie)).not.toContain('evo_session');
  expect(await page.content()).not.toContain('token-falso-de-teste');
  expect(await page.evaluate(() => JSON.stringify({ ...localStorage }) + JSON.stringify({ ...sessionStorage }))).not.toContain('token-falso');
  expect(errors).toEqual([]);
});

test('senha errada mostra o erro e mantém o e-mail', async ({ page }) => {
  await page.goto('/login');
  await page.getByLabel('E-mail').fill(EMAIL);
  await page.getByLabel('Senha').fill('errada');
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
    for (const loc of [page.getByLabel('E-mail'), page.getByLabel('Senha'), page.getByRole('button', { name: 'Entrar' })]) {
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
    await expect(page.getByLabel('Senha')).toBeFocused();
    await page.keyboard.type('senha-de-teste-10');
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/\/athletes$/);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(0);
  });
});
