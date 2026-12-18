import { expect, test, type APIRequestContext, type Page } from '@playwright/test';

const MOCK = 'http://127.0.0.1:4317';
const PASSWORD = 'senha-de-teste-10';
const STAFF = { admin: false, coach: true, athlete: false };
const ADMIN = { admin: true, coach: false, athlete: false };
const STUDENT = { admin: false, coach: false, athlete: true };

const control = (request: APIRequestContext, path: string, data: object = {}) => request.post(`${MOCK}/__test/${path}`, { data });
const mint = async (request: APIRequestContext, data: object): Promise<{ token: string; id: string }> => (await (await control(request, 'mint-invite', data)).json()) as { token: string; id: string };
const mintReset = async (request: APIRequestContext): Promise<string> => ((await (await control(request, 'mint-reset')).json()) as { token: string }).token;
const overflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
test.beforeEach(async ({ request }) => { await control(request, 'reset'); });

async function login(page: Page, email: string) {
  await page.goto('/login');
  await page.getByLabel('E-mail').fill(email);
  await page.getByLabel('Senha', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await page.waitForURL(/\/athletes$/);
}
async function acceptForm(page: Page, name = 'Pessoa Exemplo') {
  await page.getByLabel('Seu nome').fill(name);
  await page.locator('#invite-password').fill(PASSWORD);
  await page.getByLabel('Confirmar senha', { exact: true }).fill(PASSWORD);
  for (const box of await page.getByRole('checkbox').all()) await box.check();
  await page.getByRole('button', { name: 'Criar conta e entrar' }).click();
}

test.describe('convite: o código sai do endereço', () => {
  test('treinador abre o link, o endereço perde o código, cria a senha e entra', async ({ page, request, context }) => {
    const { token } = await mint(request, { email: 'novo@exemplo.test', roles: STAFF });
    const referers: Promise<string | undefined>[] = [];
    page.on('request', (r) => { referers.push(r.allHeaders().then((h) => h['referer'])); });
    const main = page.waitForResponse((r) => r.url().includes('/invite/'));
    await page.goto(`/invite/${token}`);
    const h = (await main).headers();
    expect(h['referrer-policy']).toBe('no-referrer');
    expect(h['cache-control']).toContain('no-store');
    await expect(page.getByLabel('Seu nome')).toBeVisible();
    await expect(page).toHaveURL('http://127.0.0.1:4311/invite');
    expect(await page.evaluate(() => history.length)).toBeLessThanOrEqual(2);
    expect(await page.evaluate(() => JSON.stringify({ ...localStorage }) + JSON.stringify({ ...sessionStorage }) + document.cookie)).not.toContain('convite-falso');
    expect(await page.content()).not.toContain('convite-falso'); // nem no HTML nem nos dados da página
    await expect(page.getByText('n***@exemplo.test')).toBeVisible();
    await acceptForm(page);
    await expect(page).toHaveURL(/\/athletes$/);
    expect((await context.cookies()).find((c) => c.name === '__Host-evo_session')).toMatchObject({ httpOnly: true, secure: true });
    for (const r of await Promise.all(referers)) expect(r ?? '').not.toContain('convite-falso');
  });
  test('administrador convidado entra e vê o item Equipe; o aparelho tem rótulo do navegador (L-85)', async ({ page, request }) => {
    const { token } = await mint(request, { email: 'chefe@exemplo.test', roles: ADMIN });
    await page.goto(`/invite/${token}`);
    await acceptForm(page, 'Chefe Exemplo');
    await expect(page).toHaveURL(/\/athletes$/);
    await expect(page.getByRole('link', { name: 'Equipe' })).toBeVisible();
    await page.goto('/privacy/security');
    await expect(page.getByText(/Chrome no (Windows|Mac|Linux)/)).toBeVisible();
    await expect(page.getByText('Aparelho sem nome')).toHaveCount(0);
  });
  test('login pela web também envia o rótulo montado do User-Agent (L-85)', async ({ page }) => {
    await login(page, 'aluno@exemplo.test');
    await page.goto('/privacy/security');
    await expect(page.getByText(/Chrome no (Windows|Mac|Linux)/)).toBeVisible();
  });
  test('aluno vê o código só na página pública, com "Copiar código", e nenhuma tela do administrador mostra código', async ({ page, request, context }) => {
    const { token } = await mint(request, { email: 'aluno-novo@exemplo.test', roles: STUDENT });
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await page.goto(`/invite/${token}`);
    await expect(page.getByText('Alunos entram pelo aplicativo')).toBeVisible();
    await expect(page.getByText(token)).toBeVisible();
    await expect(page).toHaveURL('http://127.0.0.1:4311/invite');
    await expect(page.getByLabel('Seu nome')).toHaveCount(0);
    await page.getByRole('button', { name: 'Copiar código' }).click();
    await expect(page.getByText('Código copiado.')).toBeVisible();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(token);
    // O administrador não vê o código em nenhuma tela.
    const admin = await context.newPage();
    await login(admin, 'admin@exemplo.test');
    for (const path of ['/team', '/team/users', '/team/invites']) {
      await admin.goto(path);
      await expect(admin.getByRole('heading', { name: 'Equipe', level: 1 })).toBeVisible();
      await admin.waitForLoadState('networkidle');
      expect(await admin.content()).not.toContain(token);
      expect(await admin.content()).not.toContain('convite-falso');
    }
    await admin.goto('/team/invites');
    await expect(admin.getByText('aluno-novo@exemplo.test')).toBeVisible();
    expect(await admin.content()).not.toContain('convite-falso');
  });
  test('link vencido, link sem código e recarregar depois de abrir', async ({ page, request }) => {
    await page.goto('/invite/0190a000-0000-7000-8000-000000000001.invalido');
    await expect(page.locator('main [role=alert]')).toHaveText('Este link não vale mais. Peça um novo convite ao administrador.');
    const { token } = await mint(request, { roles: STAFF, expired: true });
    await page.goto(`/invite/${token}`);
    await expect(page.locator('main [role=alert]')).toContainText('Este link não vale mais');
    await page.goto('/invite');
    await expect(page.getByText(/Abra o link que você recebeu/)).toBeVisible();
    const open = await mint(request, { roles: STAFF });
    await page.goto(`/invite/${open.token}`);
    await expect(page.getByLabel('Seu nome')).toBeVisible();
    await page.reload(); // o código não está mais no endereço nem guardado
    await expect(page.getByText(/Abra o link que você recebeu/)).toBeVisible();
  });
  test('senha fraca e e-mail em uso aparecem ao lado dos campos', async ({ page, request }) => {
    const { token } = await mint(request, { email: 'aluno@exemplo.test', roles: STAFF });
    await page.goto(`/invite/${token}`);
    await page.getByLabel('Seu nome').fill('Pessoa Exemplo');
    await page.locator('#invite-password').fill('curta');
    await page.getByLabel('Confirmar senha', { exact: true }).fill('curta');
    for (const box of await page.getByRole('checkbox').all()) await box.check();
    await page.getByRole('button', { name: 'Criar conta e entrar' }).click();
    const pw = page.locator('#invite-password');
    await expect(pw).toHaveAttribute('aria-invalid', 'true');
    await expect(pw).toBeFocused();
    await page.locator('#invite-password').fill(PASSWORD);
    await page.getByLabel('Confirmar senha', { exact: true }).fill(PASSWORD);
    await page.getByRole('button', { name: 'Criar conta e entrar' }).click();
    await expect(page.getByText('Não foi possível usar este e-mail.')).toBeVisible(); // o e-mail já existe em outra equipe
  });
});

test.describe('redefinição de senha', () => {
  test('pedido mostra sempre a mesma frase; o link tira o código do endereço e troca a senha uma vez', async ({ page, request }) => {
    await page.goto('/login');
    await page.getByRole('link', { name: 'Esqueci a senha' }).click();
    await expect(page).toHaveURL(/\/reset$/);
    for (const email of ['aluno@exemplo.test', 'ninguem@exemplo.test']) {
      await page.goto('/reset');
      await page.getByLabel('E-mail').fill(email);
      await page.getByRole('button', { name: 'Enviar link' }).click();
      await expect(page.getByText('Se o e-mail estiver cadastrado, enviamos um link.')).toBeVisible();
    }
    const token = await mintReset(request);
    const main = page.waitForResponse((r) => r.url().includes('/reset?token='));
    await page.goto(`/reset?token=${token}`);
    const h = (await main).headers();
    expect(h['referrer-policy']).toBe('no-referrer');
    expect(h['cache-control']).toContain('no-store');
    await expect(page.getByLabel('Nova senha', { exact: true })).toBeVisible();
    await expect(page).toHaveURL('http://127.0.0.1:4311/reset');
    expect(await page.content()).not.toContain(token); // nem no HTML nem nos dados da página
    await page.getByLabel('Nova senha', { exact: true }).fill('outra-senha-10');
    await page.getByLabel('Confirmar senha', { exact: true }).fill('outra-senha-10');
    await page.getByRole('button', { name: 'Salvar nova senha' }).click();
    await expect(page.getByText('Senha alterada. Entre com a nova senha.')).toBeVisible();
    await page.goto(`/reset?token=${token}`); // uso único
    await page.getByLabel('Nova senha', { exact: true }).fill('outra-senha-10');
    await page.getByLabel('Confirmar senha', { exact: true }).fill('outra-senha-10');
    await page.getByRole('button', { name: 'Salvar nova senha' }).click();
    await expect(page.locator('main [role=alert]')).toHaveText('Este link não vale mais. Peça um novo.');
  });
});

test.describe('equipe (administrador)', () => {
  test('cor com pouco contraste mostra o aviso e não salva; cor boa entra por <style nonce> sem atributo style', async ({ page }) => {
    const errors: string[] = [];
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
    await login(page, 'admin@exemplo.test');
    await page.getByRole('link', { name: 'Equipe' }).click();
    await expect(page).toHaveURL(/\/team$/);
    await page.getByLabel('Cor em #RRGGBB').fill('#000000');
    await expect(page.locator('main [role=alert]')).toHaveText('Esta cor tem pouco contraste. Escolha uma mais clara.');
    await page.getByRole('button', { name: 'Salvar' }).click();
    await expect(page.getByText('Equipe salva.')).toHaveCount(0);
    const team = await (await page.request.get(`${MOCK}/__test/idempotency`)).json();
    expect(team).toEqual([]);
    await page.getByLabel('Cor em #RRGGBB').fill('#1f6feb');
    await page.getByRole('button', { name: 'Salvar' }).click();
    await expect(page.getByText('Equipe salva.')).toBeVisible();
    await expect.poll(() => page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--accent').trim())).toBe('#1F6FEB');
    await page.reload();
    expect(await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--accent').trim())).toBe('#1F6FEB');
    expect(await page.evaluate(() => document.querySelectorAll('[style]:not(next-route-announcer)').length)).toBe(0);
    expect(await page.evaluate(() => document.querySelectorAll('style[nonce]').length)).toBeGreaterThan(0);
    expect(errors.filter((e) => /Content Security Policy|CSP/i.test(e))).toEqual([]);
  });
  test('cor da equipe vale depois do login (navegação interna) e na carga completa, sem violação da CSP', async ({ page, request }) => {
    await control(request, 'team', { accentHex: '#E53935' });
    const violations: string[] = [];
    page.on('console', (m) => { if (m.type() === 'error') violations.push(m.text()); });
    await login(page, 'admin@exemplo.test'); // o login leva a /athletes por navegação interna
    await expect.poll(() => page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--accent').trim().toUpperCase())).toBe('#E53935');
    expect(await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--accent-fg').trim().toUpperCase())).toBe('#000000');
    await page.goto('/athletes'); // carga completa: <style nonce>
    expect(await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--accent').trim().toUpperCase())).toBe('#E53935');
    expect(await page.evaluate(() => document.documentElement.hasAttribute('style'))).toBe(false);
    expect(violations.filter((e) => /Content Security Policy/i.test(e))).toEqual([]);
  });
  test('treinador não entra na gestão da equipe', async ({ page }) => {
    await login(page, 'aluno@exemplo.test'); // este usuário falso é treinador
    await page.goto('/team/users');
    await expect(page.getByText('Você não tem acesso a esta tela.')).toBeVisible();
    await expect(page.getByRole('link', { name: 'Equipe' })).toHaveCount(0);
  });
  test('usuários: desativar o último administrador mostra a mensagem', async ({ page }) => {
    await login(page, 'admin@exemplo.test');
    await page.goto('/team/users');
    await expect(page.getByRole('table', { name: 'Lista de usuários' })).toBeVisible();
    await page.getByRole('button', { name: 'Desativar: Administrador Exemplo', exact: true }).click();
    await expect(page.locator('main [role=alert]')).toHaveText('Administrador Exemplo: A equipe precisa de pelo menos um administrador ativo.');
    await page.getByRole('button', { name: 'Tornar administrador: Treinador Exemplo' }).click();
    await expect(page.getByRole('button', { name: 'Remover administrador: Treinador Exemplo' })).toBeVisible();
    await page.getByLabel('Papel').selectOption('athlete');
    await expect(page.getByText('Aluno Um Exemplo')).toBeVisible();
    await expect(page.getByText('Treinador Exemplo')).toHaveCount(0);
    await page.getByLabel('Papel').selectOption('admin');
    // Com outro administrador, a própria conta pode ser desativada. A sessão dela cai no pedido seguinte.
    await page.getByRole('button', { name: 'Desativar: Administrador Exemplo', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Ativar: Administrador Exemplo', exact: true })).toBeVisible();
    await page.getByLabel('Papel').selectOption('athlete');
    await expect(page).toHaveURL(/\/login\?motivo=revogada$/);
  });
  test('convites: criar, reenviar e revogar; falha de rede repete a mesma Idempotency-Key e cria um convite só', async ({ page, request }) => {
    await login(page, 'admin@exemplo.test');
    await page.goto('/team/invites');
    await page.getByLabel('E-mail da pessoa').fill('Nova.Pessoa@Exemplo.test');
    await control(request, 'drop-next'); // o convite é criado, mas a resposta se perde
    await page.getByRole('button', { name: 'Enviar convite' }).click();
    await expect(page.getByText('O sistema está fora do ar', { exact: false }).or(page.getByText('Não foi possível concluir. Tente de novo.'))).toBeVisible();
    await page.getByRole('button', { name: 'Enviar convite' }).click();
    await expect(page.getByText('Convite enviado.')).toBeVisible();
    const log = (await (await request.get(`${MOCK}/__test/idempotency`)).json()) as { key: string }[];
    expect(log).toHaveLength(2);
    expect(log[1]!.key).toBe(log[0]!.key);
    expect(((await (await request.get(`${MOCK}/__test/invite-count`)).json()) as { count: number }).count).toBe(1);
    const row = page.getByRole('row').filter({ hasText: 'nova.pessoa@exemplo.test' });
    await expect(row).toContainText('Aberto');
    await page.getByRole('button', { name: 'Reenviar o convite de nova.pessoa@exemplo.test' }).click();
    await expect(page.getByText('Convite reenviado.')).toBeVisible();
    const log2 = (await (await request.get(`${MOCK}/__test/idempotency`)).json()) as { key: string }[];
    expect(log2[2]!.key).not.toBe(log2[0]!.key); // ação nova, chave nova
    await page.getByRole('button', { name: 'Revogar o convite de nova.pessoa@exemplo.test' }).click();
    await expect(page.getByText('Convite revogado.')).toBeVisible();
    await page.getByLabel('Estado').selectOption('revoked');
    await expect(page.getByRole('row').filter({ hasText: 'nova.pessoa@exemplo.test' }).first()).toContainText('Revogado');
  });
});

test.describe('360 px e só com teclado', () => {
  test.use({ viewport: { width: 360, height: 740 } });
  test('convite, redefinição e as três telas da equipe cabem sem rolagem horizontal; alvos de 44 px', async ({ page, request }) => {
    const { token } = await mint(request, { email: 'novo@exemplo.test', roles: STAFF });
    await page.goto(`/invite/${token}`);
    await expect(page.getByLabel('Seu nome')).toBeVisible();
    expect(await overflow(page)).toBeLessThanOrEqual(0);
    for (const loc of [page.getByLabel('Seu nome'), page.locator('#invite-password'), page.getByRole('button', { name: 'Criar conta e entrar' })]) expect((await loc.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    await page.goto('/reset');
    await expect(page.getByLabel('E-mail')).toBeVisible();
    expect(await overflow(page)).toBeLessThanOrEqual(0);
    await login(page, 'admin@exemplo.test');
    for (const [path, ready] of [['/team', 'Nome da equipe'], ['/team/users', 'Papel'], ['/team/invites', 'E-mail da pessoa']] as const) {
      await page.goto(path);
      await expect(page.getByLabel(ready)).toBeVisible();
      await page.waitForLoadState('networkidle');
      expect(await overflow(page), path).toBeLessThanOrEqual(0);
    }
    await page.goto('/team/users');
    await expect(page.getByText('Treinador Exemplo')).toBeVisible();
    expect(await overflow(page)).toBeLessThanOrEqual(0);
    for (const b of await page.getByRole('button').all()) if (await b.isVisible()) expect((await b.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  });
  test('aceitar o convite só com o teclado', async ({ page, request }) => {
    const { token } = await mint(request, { email: 'teclado@exemplo.test', roles: STAFF });
    await page.goto(`/invite/${token}`);
    await page.getByLabel('Seu nome').focus();
    await page.keyboard.type('Pessoa Teclado');
    await page.keyboard.press('Tab');
    await expect(page.locator('#invite-password')).toBeFocused();
    await page.keyboard.type(PASSWORD);
    await page.keyboard.press('Tab');
    await expect(page.getByRole('button', { name: 'Mostrar: Senha', exact: true })).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(page.getByLabel('Confirmar senha', { exact: true })).toBeFocused();
    await page.keyboard.type(PASSWORD);
    for (const box of await page.getByRole('checkbox').all()) { await box.focus(); await page.keyboard.press('Space'); }
    await page.getByRole('button', { name: 'Criar conta e entrar' }).focus();
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/\/athletes$/);
  });
});
