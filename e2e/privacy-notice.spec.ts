import { expect, test, type APIRequestContext } from '@playwright/test';

// Auditoria final (LGPD): o aviso de privacidade, com o nome e o contato do encarregado, abre na web sem login.
const MOCK = 'http://127.0.0.1:4317';
const PASSWORD = 'senha-de-teste-10';
const control = (request: APIRequestContext, path: string, data: object = {}) => request.post(`${MOCK}/__test/${path}`, { data });
test.beforeEach(async ({ request }) => { await control(request, 'reset'); });

test('sem login: o rodapé do login leva ao aviso com o nome e o e-mail do encarregado', async ({ page, context }) => {
  await page.goto('/login');
  await page.getByRole('link', { name: 'Aviso de privacidade' }).click();
  await expect(page).toHaveURL(/\/privacy\/notice$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Aviso de privacidade' })).toBeVisible();
  const contact = page.getByRole('region', { name: 'Encarregado pelo tratamento de dados' });
  await expect(contact).toContainText('Encarregada Exemplo');
  await expect(contact.getByRole('link', { name: 'privacidade@exemplo.test' })).toHaveAttribute('href', 'mailto:privacidade@exemplo.test');
  await expect(page.getByText('Versão 2026-12-01, de 01/12/2026.')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Seus direitos' })).toBeVisible();
  expect(await context.cookies()).toEqual([]); // abriu sem sessão e não criou cookie
});

test('aluno logado acha o aviso no menu', async ({ page }) => {
  await page.goto('/login');
  await page.getByLabel('E-mail').fill('aluno-app@exemplo.test'); // usuário falso só aluno
  await page.getByLabel('Senha', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login'));
  await page.goto('/privacy/security');
  await page.getByRole('navigation', { name: 'Navegação principal' }).getByRole('link', { name: 'Aviso de privacidade' }).click();
  await expect(page).toHaveURL(/\/privacy\/notice$/);
  await expect(page.getByRole('region', { name: 'Encarregado pelo tratamento de dados' })).toContainText('Encarregada Exemplo');
});

test('API fora do ar: o aviso mostra o erro e "Tentar de novo" recupera', async ({ page, request }) => {
  await control(request, 'outage', { on: true });
  await page.goto('/privacy/notice');
  await expect(page.getByText('Não foi possível carregar o aviso de privacidade. Tente de novo em instantes.')).toBeVisible();
  await control(request, 'outage', { on: false });
  await page.getByRole('link', { name: 'Tentar de novo' }).click();
  await expect(page.getByRole('region', { name: 'Encarregado pelo tratamento de dados' })).toBeVisible();
});
