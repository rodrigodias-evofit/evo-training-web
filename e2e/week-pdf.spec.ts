import { expect, test, type APIRequestContext, type Page } from '@playwright/test';

const MOCK = 'http://127.0.0.1:4317';
const PASSWORD = 'senha-de-teste-10';
// Semana publicada do servidor falso das semanas (e2e/weeks-mock.mjs, versão 2): o painel aparece na página real da semana (L-111).
const VERSION = '0190a000-0000-7000-8000-0000000b0002';
const PAGE = `/weeks/${VERSION}`;
const control = (request: APIRequestContext, path: string, data: object = {}) => request.post(`${MOCK}/__test/${path}`, { data });
const overflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
test.beforeEach(async ({ request }) => { await control(request, 'reset'); });

async function login(page: Page, email = 'aluno@exemplo.test') {
  await page.goto('/login');
  await page.getByLabel('E-mail').fill(email);
  await page.getByLabel('Senha', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await page.waitForURL(/\/athletes$/);
}
const metaCalls = (page: Page) => {
  const seen = { n: 0 };
  page.on('request', (r) => { if (r.method() === 'GET' && r.url().includes(`/week-versions/${VERSION}/pdf?meta=1`)) seen.n += 1; });
  return seen;
};

test.describe('painel do PDF da semana', () => {
  test('sem PDF: "Gerar PDF" leva a "Gerando o PDF...", depois a "PDF pronto", e a consulta de 3 s para', async ({ page }) => {
    await login(page);
    const calls = metaCalls(page);
    await page.goto(PAGE);
    await expect(page.getByText('O PDF ainda não foi pedido.')).toBeVisible();
    await page.getByRole('button', { name: 'Gerar PDF' }).click();
    await expect(page.getByText('Gerando o PDF...')).toBeVisible();
    await expect(page.getByText('PDF pronto: Aluno_Exemplo_Sem_3.pdf (10 páginas)')).toBeVisible({ timeout: 15_000 });
    const link = page.getByRole('link', { name: 'Baixar PDF' });
    await expect(link).toHaveAttribute('href', `/bff/week-versions/${VERSION}/pdf`);
    await expect(page.getByRole('button', { name: 'Gerar de novo' })).toBeVisible();
    const done = calls.n;
    await page.waitForTimeout(7_000); // mais de duas voltas de 3 s: o estado é final, então não pode haver consulta nova
    expect(calls.n).toBe(done);
    const download = page.waitForEvent('download');
    await link.click();
    expect((await download).suggestedFilename()).toBe('Aluno_Exemplo_Sem_3.pdf');
  });
  test('qa_failed: mostra a sugestão e "Criar nova versão" abre a revisão do rascunho novo', async ({ page, request }) => {
    await control(request, 'pdf', { versionId: VERSION, final: 'qa_failed', polls: 0 });
    await login(page);
    await page.goto(PAGE);
    await page.getByRole('button', { name: 'Gerar PDF' }).click();
    await expect(page.getByText('O PDF não passou na checagem de qualidade.')).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText(/divida o dia em Parte 1 e Parte 2/)).toBeVisible();
    await expect(page.getByText('A semana continua publicada. Para corrigir, crie uma nova versão e aprove de novo.')).toBeVisible();
    await page.getByRole('button', { name: 'Criar nova versão' }).click();
    await page.waitForURL(/\/weeks\/[0-9a-f-]{36}$/);
  });
  test('failed: texto de falha e "Gerar de novo"', async ({ page, request }) => {
    await control(request, 'pdf', { versionId: VERSION, state: 'failed' });
    await login(page);
    await page.goto(PAGE);
    await expect(page.getByText('Não foi possível gerar o PDF. A semana continua publicada.')).toBeVisible();
    await page.getByRole('button', { name: 'Gerar de novo' }).click();
    await expect(page.getByText('Gerando o PDF...')).toBeVisible();
  });
  test('360 px sem rolagem horizontal em qa_failed', async ({ page, request }) => {
    await control(request, 'pdf', { versionId: VERSION, state: 'qa_failed' });
    await page.setViewportSize({ width: 360, height: 740 });
    await login(page);
    await page.goto(PAGE);
    await expect(page.getByText(/divida o dia em Parte 1 e Parte 2/)).toBeVisible();
    expect(await overflow(page)).toBeLessThanOrEqual(0);
  });
});
