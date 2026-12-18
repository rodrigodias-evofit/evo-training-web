import { readFileSync } from 'node:fs';
import { expect, test, type APIRequestContext, type Page } from '@playwright/test';

// HIST-ET-028: tela /team/ai (rota 24) e "Baixar CSV" da auditoria (rota 26 pelo /bff). Critérios 4 e 5.
const MOCK = 'http://127.0.0.1:4317';
const PASSWORD = 'senha-de-teste-10';
const COACH_ID = '0190a000-0000-7000-8000-0000000000c1';
const control = (request: APIRequestContext, path: string, data: object = {}) => request.post(`${MOCK}/__test/${path}`, { data });
const overflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
test.beforeEach(async ({ request }) => { await control(request, 'reset'); });

async function login(page: Page, email: string) {
  await page.goto('/login');
  await page.getByLabel('E-mail').fill(email);
  await page.getByLabel('Senha', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await page.waitForURL(/\/athletes$/);
}
/** Guarda o console e os endereços pedidos pelo navegador. */
function watch(page: Page) {
  const consoleText: string[] = [];
  const urls: string[] = [];
  page.on('console', (m) => consoleText.push(m.text()));
  page.on('request', (r) => urls.push(r.url()));
  return { consoleText, urls };
}
const WARN = 'Você usou 80% ou mais do limite de IA deste mês.';
const OVER = 'O limite de IA do mês foi atingido. Os pedidos novos ficam bloqueados até o próximo mês.';

test.describe('uso de IA do mês (/team/ai)', () => {
  test('o administrador chega pela aba "Uso de IA": valores em dólar, barra, contagens e tabela; sem CSP violada e só pelo /bff', async ({ page }) => {
    const w = watch(page);
    await login(page, 'admin@exemplo.test');
    await page.getByRole('link', { name: 'Equipe', exact: true }).click();
    await page.getByRole('link', { name: 'Uso de IA' }).click();
    await expect(page).toHaveURL(/\/team\/ai$/);
    await expect(page.getByRole('heading', { name: 'Uso de IA', level: 2 })).toBeVisible();
    await expect(page.getByRole('progressbar', { name: '15% do limite do mês' })).toHaveAttribute('aria-valuenow', '15');
    await expect(page.locator('dl')).toContainText(/Gasto\s*US\$\s1,50/);
    await expect(page.locator('dl')).toContainText(/Limite do mês\s*US\$\s10,00/);
    await expect(page.getByText(WARN)).toHaveCount(0);
    const count = (label: string) => page.locator('li', { hasText: label });
    await expect(count('Pedidos de semana')).toContainText('4');
    await expect(count('Pedidos de refeição')).toContainText('2');
    await expect(count('Pedidos de gordura corporal')).toContainText('0');
    await expect(count('Pedidos que falharam')).toContainText('1');
    const rows = page.getByRole('region', { name: 'Tabela de pedidos por tipo, com rolagem lateral' }).getByRole('row');
    await expect(rows).toHaveCount(5);
    await expect(rows.nth(4)).toContainText(/Total\s*6\s*5\s*1\s*US\$\s1,50/);
    expect(w.urls.some((u) => u.startsWith(MOCK))).toBe(false);
    expect(w.consoleText.filter((t) => /Content Security Policy|Refused to/i.test(t))).toEqual([]);
  });

  test('79,9% não avisa; 80% (gasto mais reserva) avisa; 100% diz que o limite foi atingido; limite 0 diz que não está definido', async ({ page, request }) => {
    await login(page, 'admin@exemplo.test');
    await control(request, 'closing-usage', { limitMicro: 1_000_000, spentMicro: 799_000, reservedMicro: 0 });
    await page.goto('/team/ai');
    await expect(page.getByRole('progressbar', { name: '79% do limite do mês' })).toBeVisible();
    await expect(page.getByText(WARN)).toHaveCount(0);
    await control(request, 'closing-usage', { spentMicro: 700_000, reservedMicro: 100_000 });
    await page.reload();
    await expect(page.getByRole('status').filter({ hasText: WARN })).toBeVisible();
    await control(request, 'closing-usage', { spentMicro: 1_000_000, reservedMicro: 0 });
    await page.reload();
    await expect(page.getByRole('status').filter({ hasText: OVER })).toBeVisible();
    await expect(page.getByText(WARN)).toHaveCount(0);
    await control(request, 'closing-usage', { limitMicro: 0 });
    await page.reload();
    await expect(page.getByText('O limite de IA não está definido.')).toBeVisible();
    await expect(page.getByRole('progressbar')).toHaveCount(0);
  });

  test('vazio, erro e sem internet', async ({ page, request, context }) => {
    await login(page, 'admin@exemplo.test');
    await control(request, 'closing-usage', { byKind: [] });
    await page.goto('/team/ai');
    await expect(page.getByText('Ainda não houve pedidos de IA este mês.')).toBeVisible();
    await control(request, 'closing-usage', { status: 500 });
    await page.reload();
    await expect(page.getByRole('alert').filter({ hasText: 'Não foi possível concluir. Tente de novo.' })).toBeVisible();
    await control(request, 'closing-usage', { status: null });
    await page.getByRole('button', { name: 'Tentar de novo' }).click();
    await expect(page.getByText('Ainda não houve pedidos de IA este mês.')).toBeVisible();
    await context.setOffline(true);
    await page.evaluate(() => window.dispatchEvent(new Event('online'))); // a tela lê de novo e falha sem rede
    await expect(page.getByText('Você está sem internet.')).toBeVisible();
    await context.setOffline(false);
  });

  test('treinador e aluno: "Só o administrador vê esta tela.", sem valores e sem a aba', async ({ page }) => {
    for (const email of ['aluno@exemplo.test', 'aluno-app@exemplo.test']) { // o usuário falso "aluno@" é treinador
      await login(page, email);
      await expect(page.getByRole('link', { name: 'Equipe', exact: true })).toHaveCount(0);
      await page.goto('/team/ai');
      await expect(page.locator('main').getByRole('alert')).toContainText('Só o administrador vê esta tela.');
      await expect(page.locator('main')).not.toContainText('US$');
      await expect(page.getByRole('link', { name: 'Uso de IA' })).toHaveCount(0);
      await page.context().clearCookies();
    }
  });

  test('360 px: a página não rola na horizontal; a tabela rola dentro do seu contêiner', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 800 });
    await login(page, 'admin@exemplo.test');
    await page.goto('/team/ai');
    const region = page.getByRole('region', { name: 'Tabela de pedidos por tipo, com rolagem lateral' });
    await expect(region).toBeVisible();
    expect(await overflow(page)).toBeLessThanOrEqual(0);
    expect(await region.evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(true);
  });
});

test.describe('Baixar CSV da auditoria', () => {
  test('sem as datas o botão fica desligado com o motivo; com datas baixa o arquivo com os filtros da tela', async ({ page, request }) => {
    const w = watch(page);
    await login(page, 'admin@exemplo.test');
    await page.goto('/audit');
    const button = page.getByRole('button', { name: 'Baixar CSV' });
    await expect(button).toBeDisabled();
    await expect(button).toHaveAccessibleDescription('Escolha as datas (até 366 dias)');
    await page.getByLabel('De', { exact: true }).fill('2026-12-10');
    await expect(button).toBeDisabled(); // falta a data final
    await page.getByLabel('Até', { exact: true }).fill('2026-12-10');
    await page.getByLabel('Ação', { exact: true }).selectOption('link.change');
    await expect(button).toBeEnabled();
    const [download] = await Promise.all([page.waitForEvent('download'), button.click()]);
    expect(download.suggestedFilename()).toBe('auditoria-2026-12-10-2026-12-10.csv');
    const bytes = readFileSync((await download.path())!);
    expect([...bytes.subarray(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
    const lines = bytes.subarray(3).toString('utf8').split('\r\n');
    expect(lines[0]).toBe('data_hora;ator_id;ator_papel;acao;aluno_id;tipo_objeto;objeto_id;requisicao');
    expect(lines.filter((l) => l.includes(';link.change;'))).toHaveLength(2);
    await expect(page.getByRole('status').filter({ hasText: 'Arquivo baixado.' })).toBeVisible();
    await page.getByLabel('Pessoa', { exact: true }).selectOption({ label: 'Treinador Exemplo' });
    const [second] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Baixar CSV' }).click()]);
    expect(second.suggestedFilename()).toBe('auditoria-2026-12-10-2026-12-10.csv');
    const log = (await (await request.get(`${MOCK}/__test/closing-csv-log`)).json()) as Record<string, string | null>[];
    expect(log).toEqual([
      { from: '2026-12-10', to: '2026-12-10', actorId: null, subjectId: null, action: 'link.change' },
      { from: '2026-12-10', to: '2026-12-10', actorId: COACH_ID, subjectId: null, action: 'link.change' },
    ]);
    expect(w.urls.filter((u) => u.includes('export.csv')).every((u) => u.includes('/bff/audit/export.csv?'))).toBe(true);
    expect(w.urls.some((u) => u.startsWith(MOCK))).toBe(false);
    const text = w.consoleText.join('\n');
    expect(text).not.toContain('data_hora');
    expect(text).not.toContain('link.change');
    expect(w.consoleText.filter((t) => /Content Security Policy|Refused to/i.test(t))).toEqual([]);
  });

  test('intervalo de 367 dias: a tela mostra a mensagem da API (422) e nada baixa', async ({ page }) => {
    await login(page, 'admin@exemplo.test');
    await page.goto('/audit?from=2025-12-01&to=2026-12-02');
    let downloads = 0;
    page.on('download', () => { downloads += 1; });
    await page.getByRole('button', { name: 'Baixar CSV' }).click();
    await expect(page.getByRole('alert').filter({ hasText: 'O intervalo passa de 366 dias.' })).toBeVisible();
    expect(downloads).toBe(0);
  });

  test('360 px: o botão cabe na tela e tem 44 px', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 800 });
    await login(page, 'admin@exemplo.test');
    await page.goto('/audit?from=2026-12-01&to=2026-12-17');
    const box = await page.getByRole('button', { name: 'Baixar CSV' }).boundingBox();
    expect(box!.height).toBeGreaterThanOrEqual(44);
    expect(box!.width).toBeGreaterThanOrEqual(44);
    expect(await overflow(page)).toBeLessThanOrEqual(0);
  });
});
