// HIST-ET-020: o ciclo do treinador na web contra a API real (pilha de ponta a ponta já de pé no repositório da API).
// Rode com `heavy yarn playwright test e2e/cycle.spec.ts --workers=1`. O auxiliar e2e/helpers/stack.ts sobe um `next start` próprio
// (porta 4321) apontando para a API real; o servidor falso do playwright.config.ts continua de pé, mas este teste não o usa.
// O teste pode rodar de novo contra a mesma pilha: a nova semana usa a primeira data livre (7 dias ou mais depois da última semana).
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { expect, test, type Browser, type Page } from '@playwright/test';
import { readStack, stackReady, startWeb } from './helpers/stack';

/* eslint-disable @typescript-eslint/no-explicit-any -- respostas da API conferidas campo a campo */
type Any = any;

const AI_MS = 90_000;
const PDF_MS = 30_000;
const PDF_NAME = /^PDF pronto: Aluno_Exemplo_Sem_\d+\.pdf/;

// Sem a pilha (por exemplo no `verificar --full` da web, que usa o servidor falso), o teste é pulado. E2E_REQUIRE_STACK=1 faz faltar a pilha virar falha.
test.skip(!stackReady && process.env.E2E_REQUIRE_STACK !== '1', 'pilha da API fora do ar: rode scripts/e2e-stack.mjs up e scripts/e2e-seed.mjs na API');
let seed: ReturnType<typeof readStack>['seed'];
let apiUrl = '';
let web: { base: string; stop: () => Promise<void> };

test.beforeAll(async () => {
  ({ seed, apiUrl } = readStack());
  web = await startWeb(apiUrl);
});
test.afterAll(async () => {
  await web?.stop();
});

async function api(method: string, path: string, body?: unknown, token?: string, idem = false): Promise<{ status: number; body: Any }> {
  for (let i = 0; i < 10; i++) {
    const headers: Record<string, string> = { accept: 'application/json' };
    if (body !== undefined) headers['content-type'] = 'application/json';
    if (token) headers.authorization = `Bearer ${token}`;
    if (idem) headers['idempotency-key'] = randomUUID();
    const r = await fetch(`${apiUrl}${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
    const text = await r.text();
    const parsed = text ? (JSON.parse(text) as Any) : null;
    if (r.status === 429) { // limite de entradas por minuto: espera o tempo pedido
      await new Promise((ok) => setTimeout(ok, 1000 * (parsed?.error?.retryAfterSec ?? 5)));
      continue;
    }
    return { status: r.status, body: parsed };
  }
  throw new Error(`${method} ${path}: 429 depois de 10 tentativas`);
}
const apiLogin = async (email: string, client: 'web' | 'mobile' = 'web') => {
  const r = await api('POST', '/v1/auth/login', { email, password: seed.password, client });
  expect(r.status, `login ${email}`).toBe(200);
  return r.body.token as string;
};

async function login(page: Page, email: string) {
  for (let i = 0; i < 5; i++) {
    await page.goto(`${web.base}/login`);
    await page.getByLabel('E-mail').fill(email);
    await page.getByLabel('Senha', { exact: true }).fill(seed.password);
    await page.getByRole('button', { name: 'Entrar' }).click();
    try {
      await page.waitForURL(/\/athletes$/, { timeout: 10_000 });
      return;
    } catch {
      await page.waitForTimeout(15_000); // provável 429 da entrada: espera e tenta de novo
    }
  }
  throw new Error(`a web não entrou com ${email}`);
}

const fits = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
const newPage = async (browser: Browser, small = false) =>
  (await browser.newContext({ locale: 'pt-BR', timezoneId: 'America/Sao_Paulo', ...(small ? { viewport: { width: 360, height: 740 } } : {}) })).newPage();

/** Primeira data livre: hoje, ou 7 dias depois da última semana do aluno (regra WEEK_OVERLAP). */
async function freeDate(coachToken: string): Promise<string> {
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date());
  const r = await api('GET', `/v1/athletes/${seed.A.athlete.id}/weeks`, undefined, coachToken);
  expect(r.status).toBe(200);
  const starts = (r.body.items as Any[]).map((w) => w.startDate as string).sort();
  const last = starts.at(-1);
  if (!last) return today;
  const next = new Date(`${last}T12:00:00Z`);
  next.setUTCDate(next.getUTCDate() + 7);
  const iso = next.toISOString().slice(0, 10);
  return iso > today ? iso : today;
}

/** Aprova pela tela: "Aprovar e publicar" só habilita depois de todas as caixas (avisos e restrições). */
async function approveOnScreen(page: Page) {
  await page.getByRole('link', { name: 'Ir para a aprovação' }).click();
  await expect(page.getByText('Aprovar publica a semana para o aluno agora. Não existe desfazer.')).toBeVisible();
  const approve = page.getByRole('button', { name: 'Aprovar e publicar' });
  const boxes = await page.getByRole('checkbox').all();
  if (boxes.length > 0) await expect(approve).toBeDisabled();
  for (const b of boxes) await b.check();
  await expect(approve).toBeEnabled();
  await approve.click();
  await expect(page.getByText('Semana publicada. O aluno já pode vê-la.')).toBeVisible();
}

test('ciclo do treinador na web com a API real, em 1280 px e em 360 px', async ({ browser }) => {
  test.setTimeout(420_000);
  const coachToken = await apiLogin(seed.A.coach.email);
  const startDate = await freeDate(coachToken);
  const coach = await newPage(browser);
  await login(coach, seed.A.coach.email);
  let weekUrl = '';
  let versionId = '';

  await test.step('1 nova semana pela IA, com a caixa das restrições; o editor abre em até 90 s', async () => {
    await coach.getByRole('link', { name: seed.A.athlete.name, exact: true }).click();
    await expect(coach.getByRole('heading', { name: seed.A.athlete.name })).toBeVisible();
    await coach.getByRole('link', { name: 'Nova semana' }).click();
    await expect(coach.getByRole('heading', { name: 'Nova semana' })).toBeVisible();
    await coach.getByLabel('Data de início').fill(startDate);
    await coach.getByRole('combobox', { name: 'Objetivo da semana' }).selectOption('progredir');
    await coach.getByRole('radio', { name: 'Proposta da IA', exact: true }).check();
    const box = coach.getByRole('checkbox', { name: 'Confirmei com o aluno as restrições dele' });
    // A semente não concede (a) health, mas o ciclo da API (teste 8) concede. Com (a) em vigor a caixa não aparece (comportamento da tela).
    if (await box.count()) await box.check();
    await coach.getByRole('button', { name: 'Criar' }).click();
    await expect(coach.getByText('A IA está montando a semana. Isso leva até 90 segundos.')).toBeVisible();
    await expect(coach.getByText('Proposta pronta')).toBeVisible({ timeout: AI_MS });
    await expect(coach.getByRole('heading', { name: 'Revisão da semana' })).toBeVisible();
    weekUrl = coach.url();
    versionId = /\/weeks\/([0-9a-f-]{36})$/.exec(weekUrl)![1]!;
  });

  await test.step('2 revisão: filtro com 7 categorias, sem violação dura, aprovação depois dos avisos', async () => {
    await coach.getByText('Legenda das mudanças').click();
    await expect(coach.getByRole('list', { name: 'Legenda das mudanças' }).getByRole('listitem')).toHaveCount(7);
    await expect(coach.getByRole('group', { name: 'Filtrar por mudança' }).getByRole('button')).toHaveCount(8); // "Todas" e as 7 categorias
    const errors = coach.getByRole('region', { name: 'Erros que bloqueiam a aprovação (0)' });
    await expect(errors.getByText('Nenhum erro.')).toBeVisible();
    await approveOnScreen(coach);
  });

  await test.step('3 painel do PDF chega a "PDF pronto" em até 30 s e o download devolve %PDF', async () => {
    await coach.goto(weekUrl);
    await expect(coach.getByText(PDF_NAME)).toBeVisible({ timeout: PDF_MS });
    const link = coach.getByRole('link', { name: 'Baixar PDF' });
    const href = await link.getAttribute('href');
    expect(href).toBe(`/bff/week-versions/${versionId}/pdf`);
    // Clique real: o /bff só aceita pedido da mesma origem (sec-fetch-site), como o navegador manda.
    const download = coach.waitForEvent('download');
    await link.click();
    const file = await download;
    expect(file.suggestedFilename()).toMatch(/^Aluno_Exemplo_Sem_\d+\.pdf$/);
    expect(readFileSync((await file.path())!).subarray(0, 4).toString('latin1')).toBe('%PDF');
  });

  const sessionId = randomUUID();
  const note = `Dor leve no ombro (web ${sessionId.slice(0, 8)})`;
  await test.step('4 o aluno envia séries e dor pela API; a web mostra a sessão e o alerta, e "Marcar como visto" tira o item', async () => {
    const athlete = await apiLogin(seed.A.athlete.email, 'mobile');
    const texts = await api('GET', '/v1/consents/texts', undefined, athlete);
    const health = (texts.body.texts as Any[]).find((t) => t.kind === 'health');
    expect((await api('POST', '/v1/athletes/me/consents', { kind: 'health', textVersion: health.version, decision: 'granted' }, athlete)).status).toBe(200);
    const cur = await api('GET', '/v1/athletes/me/weeks/current', undefined, athlete);
    expect(cur.status).toBe(200);
    const week = cur.body.current;
    const day = (week.days as Any[]).find((d) => d.blocks.some((b: Any) => b.items.length > 0));
    const items = (day.blocks as Any[]).flatMap((b) => b.items as Any[]);
    const started = new Date(Date.now() - 30 * 60_000).toISOString();
    const deviceId = randomUUID();
    const ops: Any[] = [{ seq: 0, entity: 'session', id: sessionId, rev: 1, deleted: false, data: { weekVersionId: week.versionId, dayIndex: day.dayIndex, deviceId, startedAt: started, finishedAt: null, effortRpe: 7, note: null } }];
    items.slice(0, 3).forEach((it, i) => ops.push({ seq: i + 1, entity: 'set', id: randomUUID(), rev: 1, deleted: false, data: { sessionId, weekItemId: it.id, exerciseId: it.exerciseId, setNo: 1, loadKg: 30, reps: 8, rpe: 7, done: true, performedAt: started } }));
    ops.push({ seq: ops.length, entity: 'pain_alert', id: randomUUID(), rev: 1, deleted: false, data: { sessionId, exerciseId: items[0].exerciseId, note } });
    const sent = await api('POST', '/v1/sync/batch', { deviceId, ops }, athlete);
    expect(sent.status).toBe(200);
    expect((sent.body.results as Any[]).map((r) => r.result)).toEqual(Array(ops.length).fill('applied'));

    await coach.goto(`${web.base}/athletes/${seed.A.athlete.id}/sessions`);
    await expect(coach.getByRole('heading', { name: 'Sessões de treino' })).toBeVisible();
    await expect(coach.locator(`a[href*="${sessionId}"]`)).toBeVisible();
    await coach.goto(`${web.base}/pain-alerts`);
    const row = coach.getByRole('table', { name: 'Alertas de dor não vistos' }).getByRole('row').filter({ hasText: note });
    await expect(row).toHaveCount(1);
    await row.getByRole('button', { name: /Marcar como visto/ }).click();
    await expect(row).toHaveCount(0);
    await coach.reload();
    await expect(coach.getByRole('heading', { name: 'Alertas de dor' })).toBeVisible();
    await expect(coach.getByText(note)).toHaveCount(0);
  });

  await test.step('5 as mesmas telas em 360 x 740, sem rolagem horizontal', async () => {
    const small = await newPage(browser, true);
    await login(small, seed.A.coach.email);
    const check = async (what: string) => expect(await fits(small), `${what} em 360 px`).toBe(true);
    await small.goto(`${web.base}/athletes/${seed.A.athlete.id}/new-week`);
    await expect(small.getByRole('heading', { name: 'Nova semana' })).toBeVisible();
    await small.getByLabel('Data de início').fill(startDate);
    await small.getByRole('radio', { name: 'Proposta da IA', exact: true }).check();
    await check('Nova semana');
    // Revisão e aprovação em 360 px: uma nova versão da semana publicada no passo 2, aprovada pela tela pequena.
    await small.goto(weekUrl);
    await small.getByRole('button', { name: 'Criar nova versão' }).click();
    await expect(small.getByText(/^Versão 2 · Rascunho/)).toBeVisible();
    await expect(small.getByRole('heading', { name: 'Revisão da semana' })).toBeVisible();
    await check('Revisão');
    const draftUrl = small.url();
    await small.getByRole('link', { name: 'Ir para a aprovação' }).click();
    await expect(small.getByText('Aprovar publica a semana para o aluno agora. Não existe desfazer.')).toBeVisible();
    await check('Aprovação');
    await small.goBack();
    await expect(small.getByRole('heading', { name: 'Revisão da semana' })).toBeVisible();
    await approveOnScreen(small);
    await check('Aprovação publicada');
    await small.goto(draftUrl);
    await expect(small.getByText(PDF_NAME)).toBeVisible({ timeout: PDF_MS });
    await check('PDF');
    await small.goto(`${web.base}/athletes/${seed.A.athlete.id}/sessions`);
    await expect(small.locator(`a[href*="${sessionId}"]`)).toBeVisible();
    await check('Sessões');
    await small.goto(`${web.base}/pain-alerts`);
    await expect(small.getByRole('heading', { name: 'Alertas de dor' })).toBeVisible();
    await check('Dor');
    await small.context().close();
  });

  await test.step('6 o treinador da equipe B abre a semana de A e vê "sem acesso", nunca os dados', async () => {
    const other = await newPage(browser);
    await login(other, seed.B.coach.email);
    await other.goto(weekUrl.replace(/^https?:\/\/[^/]+/, web.base));
    await expect(other.getByText('Semana não encontrada')).toBeVisible();
    const body = await other.locator('body').innerText();
    expect(body).not.toContain('Revisão da semana');
    expect(body).not.toMatch(/Publicada por|PDF pronto|Aluno_Exemplo_Sem/);
    await other.context().close();
  });
  await coach.context().close();
});
