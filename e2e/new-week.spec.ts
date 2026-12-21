import { expect, test, type APIRequestContext, type Page } from '@playwright/test';

const MOCK = 'http://127.0.0.1:4317';
const PASSWORD = 'senha-de-teste-10';
const D2 = '0190a000-0000-7000-8000-0000000000d2'; // autorização de saúde vigente
const D3 = '0190a000-0000-7000-8000-0000000000d3'; // sem autorização de saúde vigente
const V3 = '0190a000-0000-7000-8000-0000000b0003';
const control = (request: APIRequestContext, path: string, data: object = {}) => request.post(`${MOCK}/__test/${path}`, { data });
const overflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
const requests = async (request: APIRequestContext) => (await (await request.get(`${MOCK}/__test/weeks-requests`)).json()) as { method: string; path: string; key: string }[];
const complete = (request: APIRequestContext, athleteId: string) => control(request, 'profile', { athleteId, patch: { goal: 'strength', level: 'beginner', daysPerWeek: 3, minutesPerSession: 60 } });

test.beforeEach(async ({ request }) => {
  await control(request, 'reset');
  await complete(request, D2);
});

async function login(page: Page, email = 'aluno@exemplo.test') {
  await page.goto('/login');
  await page.getByLabel('E-mail').fill(email);
  await page.getByLabel('Senha', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await page.waitForURL(/\/athletes$/);
}
async function fill(page: Page, athlete = D2, intent = 'segurar', date = '2027-03-01', from = 'Em branco') {
  await page.goto(`/athletes/${athlete}/new-week`);
  await page.getByLabel('Data de início').fill(date);
  await page.getByRole('combobox', { name: 'Objetivo da semana' }).selectOption(intent);
  await page.getByRole('radio', { name: from, exact: true }).check();
}

test.describe('lista e formulário', () => {
  test('a página do aluno lista as semanas e leva ao formulário', async ({ page }) => {
    await login(page);
    await page.goto(`/athletes/${D2}`);
    await expect(page.getByRole('heading', { name: 'Semanas' })).toBeVisible();
    const list = page.getByRole('list', { name: 'Semanas do aluno' });
    await expect(list.getByRole('link', { name: 'Semana de 21/12/2026' })).toBeVisible();
    await expect(list.getByText('Versão 1 · Rascunho · Progredir')).toBeVisible();
    await page.getByRole('link', { name: 'Nova semana' }).click();
    await expect(page).toHaveURL(new RegExp(`/athletes/${D2}/new-week$`));
    await expect(page.getByRole('heading', { name: 'Nova semana' })).toBeVisible();
  });

  test('criar semana em branco: botão só habilita com data e intenção, e abre o rascunho', async ({ page }) => {
    await login(page);
    await page.goto(`/athletes/${D2}/new-week`);
    const create = page.getByRole('button', { name: 'Criar' });
    await expect(create).toBeDisabled();
    await page.getByLabel('Data de início').fill('2027-03-01');
    await expect(create).toBeDisabled();
    const first = page.getByRole('option').nth(1);
    await expect(first).toHaveAccessibleName(/Progredir.*recomendado/); // a recomendada vem no alto
    await expect(page.getByRole('option', { name: /^Pico/ })).toBeDisabled();
    await expect(page.getByText('O pico exige marca de 1RM.')).toBeVisible();
    await page.getByRole('combobox', { name: 'Objetivo da semana' }).selectOption('segurar');
    await expect(create).toBeEnabled();
    await expect(page.getByRole('checkbox')).toHaveCount(0); // aluno com autorização de saúde vigente: sem a caixa
    await create.click();
    await expect(page).toHaveURL(/\/weeks\/0190a000/);
    await expect(page.getByRole('heading', { name: 'Semana de 01/03/2027' })).toBeVisible();
    await expect(page.getByText('Rascunho pronto')).toBeVisible();
    await page.getByRole('button', { name: 'Adicionar o dia 1' }).click();
    await expect(page.getByText('Resumo das mudanças')).toHaveCount(0);
    await page.getByRole('button', { name: 'Dividir o dia em sessões' }).click();
    await page.getByRole('combobox', { name: 'Sessão' }).selectOption('2');
    await page.getByRole('button', { name: 'Adicionar bloco' }).click();
    await expect(page.getByLabel('Buscar exercício')).toBeFocused();
    await page.getByRole('dialog').getByRole('button', { name: 'Cancelar' }).click();
    const block = page.getByRole('region', { name: 'Força, Sessão 2' });
    await block.getByRole('button', { name: 'Adicionar exercício' }).click();
    await page.getByLabel('Buscar exercício').fill('agacha');
    await page.getByRole('button', { name: 'Escolher Agachamento livre' }).click();
    await page.getByLabel('Séries', { exact: true }).fill('3');
    await page.getByLabel('Repetições').fill('12');
    await page.getByRole('button', { name: 'Finalizar e voltar ao treino' }).click();
    await expect(block.getByText('3 x 12')).toBeVisible();
    await page.getByRole('button', { name: 'Adicionar o dia 2' }).click();
    await expect(page.getByText('Itens que saíram')).toHaveCount(0);
    await expect(page.getByText('Resumo das mudanças')).toHaveCount(0);
  });

  test('aluno sem a autorização de saúde: a caixa aparece, bloqueia o botão e a tela não fala de lesão', async ({ page, request }) => {
    await complete(request, D3);
    await login(page);
    await fill(page, D3, 'segurar', '2027-06-07');
    const create = page.getByRole('button', { name: 'Criar' });
    await expect(page.getByText('Confirme com o aluno as restrições dele antes de criar a semana.')).toBeVisible();
    await expect(create).toBeDisabled();
    expect(await page.locator('body').innerText()).not.toMatch(/les(ã|a)o/i);
    await page.getByRole('checkbox', { name: 'Confirmei com o aluno as restrições dele' }).check();
    await expect(create).toBeEnabled();
    await create.click();
    await expect(page).toHaveURL(/\/weeks\/0190a000/);
  });

  test('ficha incompleta: avisa os campos que faltam e bloqueia', async ({ page }) => {
    await login(page);
    await fill(page, D3);
    await expect(page.getByText('O perfil do aluno está incompleto: faltam objetivo, nível, dias por semana, minutos por sessão.')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Criar' })).toBeDisabled();
  });

  test('datas a menos de 7 dias de outra semana são recusadas com mensagem clara', async ({ page }) => {
    await login(page);
    await fill(page, D2, 'segurar', '2026-12-24');
    await page.getByRole('button', { name: 'Criar' }).click();
    await expect(page.getByRole('alert').filter({ hasText: 'Já existe uma semana a menos de 7 dias desta data.' })).toBeVisible();
  });
});

test.describe('pedido que gasta dinheiro: um só pedido', () => {
  test('clique duplo cria uma só semana', async ({ page, request }) => {
    await login(page);
    await fill(page, D2, 'segurar', '2027-03-01', 'Proposta da IA');
    await control(request, 'weeks-generation', { mode: 'hold' });
    await page.getByRole('button', { name: 'Criar' }).dblclick();
    await expect(page).toHaveURL(/\/weeks\/0190a000/);
    const posts = (await requests(request)).filter((r) => r.method === 'POST' && r.path.endsWith('/weeks'));
    expect(posts).toHaveLength(1);
    expect((await (await request.get(`${MOCK}/__test/weeks-state`)).json()).weeks).toBe(7);
  });

  test('a resposta se perde: tocar de novo reenvia a mesma chave e não cria duas semanas', async ({ page, request }) => {
    await login(page);
    await fill(page, D2, 'segurar', '2027-03-01', 'Proposta da IA');
    await control(request, 'weeks-generation', { mode: 'hold' });
    await control(request, 'weeks-drop-next');
    const create = page.getByRole('button', { name: 'Criar' });
    await create.click();
    await expect(page.getByRole('alert').filter({ hasText: 'Não foi possível concluir. Tente de novo.' })).toBeVisible();
    await expect(page).toHaveURL(/new-week$/);
    await create.click();
    await expect(page).toHaveURL(/\/weeks\/0190a000/);
    const posts = (await requests(request)).filter((r) => r.method === 'POST' && r.path.endsWith('/weeks'));
    expect(posts).toHaveLength(2);
    expect(posts[1]!.key).toBe(posts[0]!.key);
    expect((await (await request.get(`${MOCK}/__test/weeks-state`)).json()).weeks).toBe(7); // uma só semana nova
  });
});

test.describe('espera da IA', () => {
  test('a IA monta a semana: espera, "Proposta pronta" e a revisão', async ({ page, request }) => {
    await login(page);
    await fill(page, D2, 'segurar', '2027-03-01', 'Proposta da IA');
    await control(request, 'weeks-generation', { mode: 'succeed', afterPolls: 3 });
    await page.getByRole('button', { name: 'Criar' }).click();
    await expect(page.getByText('A IA está montando a semana. Isso leva até 90 segundos.')).toBeVisible();
    await expect(page.getByText('Proposta pronta')).toBeVisible({ timeout: 15_000 });
    await expect(page.getByRole('heading', { name: 'Revisão da semana' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Ir para a aprovação' })).toBeVisible();
  });

  test('a IA falha: mostra o motivo, avisa que a semana começou vazia e libera a revisão', async ({ page, request }) => {
    await login(page);
    await fill(page, D2, 'segurar', '2027-03-01', 'Proposta da IA');
    await control(request, 'weeks-generation', { mode: 'fail', afterPolls: 2 });
    await page.getByRole('button', { name: 'Criar' }).click();
    await expect(page.getByText('A resposta da IA não pôde ser usada.')).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText('A semana começou vazia. Você pode montá-la à mão.')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Revisão da semana' })).toBeVisible();
  });

  test('sair e voltar mostra o estado certo; demorando, "Montar à mão" apaga o rascunho e cria um vazio, com confirmação', async ({ page, request }) => {
    await login(page);
    await fill(page, D2, 'segurar', '2027-03-01', 'Proposta da IA');
    await control(request, 'weeks-generation', { mode: 'hold' });
    await page.getByRole('button', { name: 'Criar' }).click();
    await expect(page.getByText('A IA está montando a semana. Isso leva até 90 segundos.')).toBeVisible();
    const url = page.url();
    await page.goto(`/athletes/${D2}`);
    await page.goto(url);
    await expect(page.getByText('A IA está montando a semana. Isso leva até 90 segundos.')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Montar à mão' })).toHaveCount(0); // ainda não passaram 10 s
    await expect(page.getByText('Está demorando. Você pode esperar ou montar a semana à mão.')).toBeVisible({ timeout: 15_000 });
    await page.getByRole('button', { name: 'Montar à mão' }).click();
    await expect(page.getByText(/apaga este rascunho e cria outro, vazio/)).toBeVisible();
    await page.getByRole('button', { name: 'Continuar esperando' }).click();
    await expect(page.getByText(/apaga este rascunho/)).toHaveCount(0);
    await page.getByRole('button', { name: 'Montar à mão' }).click();
    await page.getByRole('button', { name: 'Apagar e montar à mão' }).click();
    await expect(page.getByText('Rascunho pronto')).toBeVisible();
    expect(page.url()).not.toBe(url);
    const state = (await (await request.get(`${MOCK}/__test/weeks-state`)).json()) as { versions: { id: string; state: string }[] };
    expect(state.versions.some((v) => url.endsWith(v.id))).toBe(false); // o rascunho da IA foi apagado
    expect(state.versions.filter((v) => v.state === 'draft')).toHaveLength(5); // 4 de semente e o novo, em branco
  });
});

test.describe('acessibilidade e tamanho', () => {
  test('a 360 px não há rolagem horizontal no formulário, na espera e na lista', async ({ page, request }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    await login(page);
    await page.goto(`/athletes/${D2}`);
    await expect(page.getByRole('heading', { name: 'Semanas' })).toBeVisible();
    expect(await overflow(page)).toBeLessThanOrEqual(0);
    await fill(page, D2, 'segurar', '2027-03-01', 'Proposta da IA');
    expect(await overflow(page)).toBeLessThanOrEqual(0);
    await control(request, 'weeks-generation', { mode: 'hold' });
    await page.getByRole('button', { name: 'Criar' }).click();
    await expect(page.getByText('A IA está montando a semana. Isso leva até 90 segundos.')).toBeVisible();
    expect(await overflow(page)).toBeLessThanOrEqual(0);
    await expect(page.getByRole('button', { name: 'Montar à mão' })).toBeVisible({ timeout: 15_000 });
    expect(await overflow(page)).toBeLessThanOrEqual(0);
  });

  test.describe('teclado', () => {
    test('só com o teclado: preenche, escolhe e cria; a mudança de estado é anunciada', async ({ page }) => {
      await login(page);
      await page.goto(`/athletes/${D2}/new-week`);
      await page.getByLabel('Data de início').fill('2027-03-01'); // a ordem dia/mês do campo nativo depende do idioma do navegador, então a data entra por `fill`
      const goal = page.getByRole('combobox', { name: 'Objetivo da semana' });
      await goal.focus();
      await page.keyboard.press('s');
      await expect(goal).toHaveValue('segurar');
      await page.getByRole('button', { name: 'Criar' }).focus();
      await page.keyboard.press('Enter');
      await expect(page).toHaveURL(/\/weeks\/0190a000/);
      await expect(page.locator('[role="status"][aria-live="polite"]').filter({ hasText: 'Rascunho pronto' })).toBeVisible();
    });
  });

  test('alvos de toque de 44 px nos botões e na lista do formulário', async ({ page }) => {
    await login(page);
    await page.goto(`/athletes/${D2}/new-week`);
    for (const target of [page.getByRole('button', { name: 'Criar' }), page.getByRole('link', { name: 'Voltar para o aluno' }), page.getByRole('combobox', { name: 'Objetivo da semana' })]) {
      const box = await target.first().boundingBox();
      expect(box!.height).toBeGreaterThanOrEqual(43.5);
    }
  });
});

test.describe('papéis', () => {
  test('o administrador não vê a lista de semanas nem abre a semana', async ({ page }) => {
    await login(page, 'admin@exemplo.test');
    await page.goto(`/athletes/${D2}`);
    await expect(page.getByRole('heading', { name: 'Semanas' })).toHaveCount(0);
    await page.goto(`/weeks/${V3}`);
    await expect(page.getByText('Você não tem acesso a esta tela.')).toBeVisible();
    await expect(page.getByRole('link', { name: 'Ir para a aprovação' })).toHaveCount(0);
  });
});
