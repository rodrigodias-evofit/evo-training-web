import { expect, test, type APIRequestContext, type Page } from '@playwright/test';

const MOCK = 'http://127.0.0.1:4317';
const PASSWORD = 'senha-de-teste-10';
const control = (request: APIRequestContext, path: string, data: object = {}) => request.post(`${MOCK}/__test/${path}`, { data });
const overflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
const COHORT_MORNING = '0190a000-0000-7000-8000-c0c000000001';
const WOD_PUBLISHED = '0190a000-0000-7000-8000-b0d000000001';
const WOD_DRAFT = '0190a000-0000-7000-8000-b0d000000002';
test.beforeEach(async ({ request }) => { await control(request, 'reset'); });

async function login(page: Page, email: string) {
  await page.goto('/login');
  await page.getByLabel('E-mail').fill(email);
  await page.getByLabel('Senha', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await page.waitForURL(/\/athletes$/);
}
const nav = (page: Page) => page.getByRole('navigation', { name: 'Navegação principal' });
const card = (page: Page, n = 1, b = 1) => page.getByRole('group', { name: `Movimento ${n} do bloco ${b}` });
async function pickExercise(page: Page, n: number, search: string, name: string) {
  await card(page, n).getByLabel(`Buscar exercício: Movimento ${n} do bloco 1`, { exact: true }).fill(search);
  await card(page, n).getByLabel(`Exercício: Movimento ${n} do bloco 1`, { exact: true }).selectOption({ label: name });
}

test.describe('turmas', () => {
  test('o menu leva a Turmas; a lista mostra o total e a turma diz quantos alunos são de outros treinadores', async ({ page }) => {
    await login(page, 'aluno@exemplo.test'); // este usuário falso é treinador
    await nav(page).getByRole('link', { name: 'Turmas' }).click();
    await expect(page).toHaveURL(/\/cohorts$/);
    await expect(page.getByRole('table', { name: 'Lista de turmas' })).toBeVisible();
    await expect(page.getByRole('row').filter({ hasText: 'Turma da manhã' })).toContainText('3 alunos');
    await page.getByRole('link', { name: 'Turma da manhã' }).click();
    await expect(page.getByRole('heading', { name: 'Turma da manhã' })).toBeVisible();
    await expect(page.getByText('1 aluno é de outro treinador e continua na turma. Você não vê o nome dele.')).toBeVisible();
    await expect(page.getByRole('listitem').filter({ hasText: 'Bruna Exemplo' })).toBeVisible();
    await expect(page.getByText('Aluno Um Exemplo')).toHaveCount(0);
  });
  test('cria uma turma, bloqueia nome repetido, troca alunos e arquiva só depois da confirmação', async ({ page }) => {
    await login(page, 'aluno@exemplo.test');
    await page.goto('/cohorts');
    await page.getByRole('button', { name: 'Nova turma' }).click();
    await page.getByLabel('Nome da turma').fill('Turma da manhã');
    await page.getByRole('button', { name: 'Criar turma' }).click();
    await expect(page.getByText('Já existe uma turma ativa com este nome.')).toBeVisible();
    await page.getByLabel('Nome da turma').fill('Turma Nova');
    await page.getByLabel('Carlos Exemplo').check();
    await page.getByRole('button', { name: 'Criar turma' }).click();
    await expect(page.getByText('Turma criada.')).toBeVisible();
    await page.getByRole('link', { name: 'Turma Nova' }).click();
    await expect(page.getByRole('heading', { name: 'Turma Nova' })).toBeVisible();
    await page.getByLabel('Bruna Exemplo').check();
    await page.getByRole('button', { name: 'Salvar alunos' }).click();
    await expect(page.getByText('Alunos salvos.')).toBeVisible();
    await expect(page.getByText('2 alunos', { exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Arquivar turma' }).click();
    await expect(page.getByRole('alertdialog')).toContainText('Não há ação para reativar a turma.');
    await page.getByRole('button', { name: 'Cancelar' }).click();
    await expect(page.getByRole('alertdialog')).toHaveCount(0);
    await page.getByRole('button', { name: 'Arquivar turma' }).click();
    await page.getByRole('button', { name: 'Confirmar arquivamento' }).click();
    await expect(page).toHaveURL(/\/cohorts$/);
    await expect(page.getByRole('link', { name: 'Turma Nova' })).toHaveCount(0);
    await page.getByLabel('Mostrar turmas arquivadas').check();
    await expect(page.getByRole('link', { name: 'Turma Nova' })).toBeVisible();
  });
  test('o administrador lê as turmas com todos os alunos e não vê botões de mudança', async ({ page }) => {
    await login(page, 'admin@exemplo.test');
    await page.goto(`/cohorts/${COHORT_MORNING}`);
    await expect(page.getByRole('listitem').filter({ hasText: 'Aluno Um Exemplo' })).toBeVisible();
    await expect(page.getByText(/outro treinador|outros treinadores/)).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Arquivar turma' })).toHaveCount(0);
  });
});

test.describe('WOD: editor', () => {
  test('trio: 20 repetições mostram o erro e desligam "Publicar"; 21 mostram "7 por atleta"; salva, publica pedindo a turma e abre o WOD só para leitura', async ({ page }) => {
    await login(page, 'aluno@exemplo.test');
    await nav(page).getByRole('link', { name: 'WOD' }).click();
    await expect(page.getByRole('table', { name: 'Lista de WOD' })).toBeVisible();
    await page.getByRole('link', { name: 'Novo WOD' }).click();
    await page.getByLabel('Título', { exact: true }).fill('Treino em trio');
    await page.getByLabel('Formato').selectOption('for_time'); // o primeiro formato da lista (AMRAP) pede os minutos
    await page.getByLabel('Modalidade').selectOption('trio');
    await pickExercise(page, 1, 'agach', 'Agachamento livre');
    await card(page).getByLabel('Repetições').fill('20');
    await expect(page.getByText('No trio, as repetições precisam ser divisíveis por 3. Use 21 em vez de 20.')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Publicar' })).toBeDisabled();
    await card(page).getByLabel('Repetições').fill('21');
    await expect(page.getByText('Divisão: 7 por atleta')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Publicar' })).toBeEnabled();
    await page.getByRole('button', { name: 'Salvar rascunho' }).click();
    await expect(page).toHaveURL(/\/wods\/[0-9a-f-]{36}$/);
    await expect(page.getByRole('heading', { name: 'Treino em trio' })).toBeVisible();
    await page.getByRole('button', { name: 'Publicar' }).click();
    const dialog = page.getByRole('alertdialog', { name: 'Publicar este WOD?' });
    await expect(dialog).toContainText('Depois de publicado, o WOD não muda mais.');
    await dialog.getByLabel('Turma que vai ver o WOD').selectOption({ label: 'Turma da noite' });
    await dialog.getByRole('button', { name: 'Confirmar publicação' }).click();
    await expect(page.getByText('WOD publicado.')).toBeVisible();
    await expect(page.getByText('Este WOD já foi publicado e não muda. Para ajustar, duplique.')).toBeVisible();
    await expect(page.getByText('Turma da noite')).toBeVisible();
    await expect(page.getByLabel('Título', { exact: true })).toHaveCount(0);
    await page.getByRole('button', { name: 'Duplicar como rascunho' }).click();
    await expect(page.getByRole('heading', { name: 'Treino em trio (cópia)' })).toBeVisible();
    await expect(page.getByLabel('Título', { exact: true })).toHaveValue('Treino em trio (cópia)');
  });
  test('sugestão de conversão: mostra a contagem sem nomes, "Aceitar" preenche a escalada e o texto fica gravado', async ({ page, request }) => {
    const seeded = await (await control(request, 'seed-bike-wod')).json();
    await login(page, 'aluno@exemplo.test');
    await page.goto(`/wods/${seeded.wodId}`);
    const hint = page.getByRole('group', { name: 'Sugestão de escalada: Bicicleta ergométrica' });
    await expect(hint).toContainText('2 alunos sem Bicicleta ergométrica.');
    await expect(hint).toContainText('Sugestão: Corrida de 200 m.');
    await expect(page.getByText('Bruna Exemplo')).toHaveCount(0);
    await hint.getByRole('button', { name: 'Aceitar' }).click();
    await expect(card(page).getByLabel('Texto da escalada')).toHaveValue('Corrida de 200 m');
    await page.getByRole('button', { name: 'Salvar rascunho' }).click();
    await expect(page.getByText('Rascunho salvo.')).toBeVisible();
    await page.reload();
    await card(page).getByRole('tab', { name: 'Escalada' }).click();
    await expect(card(page).getByLabel('Texto da escalada')).toHaveValue('Corrida de 200 m');
  });
  test('falha de rede ao publicar: o reenvio usa a mesma chave e o WOD é publicado uma vez só', async ({ page, request }) => {
    await login(page, 'aluno@exemplo.test');
    await page.goto(`/wods/${WOD_DRAFT}`);
    await control(request, 'wods-drop-next');
    await page.getByRole('button', { name: 'Publicar' }).click();
    await page.getByRole('button', { name: 'Confirmar publicação' }).click();
    await expect(page.getByRole('alertdialog').getByRole('alert')).toBeVisible();
    await page.getByRole('button', { name: 'Confirmar publicação' }).click();
    await expect(page.getByText('WOD publicado.')).toBeVisible();
    const log = (await (await request.get(`${MOCK}/__test/wods-publish-log`)).json()) as { wodId: string; key: string }[];
    const mine = log.filter((l) => l.wodId === WOD_DRAFT);
    expect(mine).toHaveLength(2);
    expect(mine[1]!.key).toBe(mine[0]!.key);
    await page.goto('/wods');
    await page.getByLabel('Estado').selectOption('published');
    await expect(page.getByRole('row').filter({ hasText: 'Treino de segunda' })).toHaveCount(1);
  });
  test('só com o teclado: o foco vai para a confirmação, as abas respondem às setas e Esc fecha a confirmação sem publicar', async ({ page }) => {
    await login(page, 'aluno@exemplo.test');
    await page.goto(`/wods/${WOD_DRAFT}`);
    const rx = card(page).getByRole('tab', { name: 'Rx' });
    await rx.focus();
    await page.keyboard.press('ArrowRight');
    await expect(card(page).getByRole('tab', { name: 'Escalada' })).toBeFocused();
    await expect(card(page).getByLabel('Texto da escalada')).toBeVisible();
    await page.getByRole('button', { name: 'Publicar' }).focus();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('alertdialog')).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(page.getByLabel('Turma que vai ver o WOD')).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('alertdialog')).toHaveCount(0);
    await expect(page.getByText('WOD publicado.')).toHaveCount(0);
  });
  test('sair com o WOD não salvo pede confirmação; "Sair" da conta apaga o texto guardado nesta aba', async ({ page }) => {
    const KEY = `evo.wod.draft.${WOD_DRAFT}`;
    const stored = () => page.evaluate((k) => sessionStorage.getItem(k), KEY);
    await login(page, 'aluno@exemplo.test');
    await page.goto(`/wods/${WOD_DRAFT}`);
    await page.getByLabel('Título', { exact: true }).fill('Treino de segunda mudado');
    await expect.poll(stored).toContain('Treino de segunda mudado');
    await nav(page).getByRole('link', { name: 'Alunos' }).click();
    await expect(page.getByRole('heading', { name: 'Sair sem salvar?' })).toBeVisible();
    await expect(page).toHaveURL(new RegExp(`/wods/${WOD_DRAFT}$`));
    await page.getByRole('button', { name: 'Continuar editando' }).click();
    await expect(page.getByRole('heading', { name: 'Sair sem salvar?' })).toHaveCount(0);
    await page.getByRole('button', { name: 'Sair', exact: true }).click();
    await expect(page.getByText('Se sair da conta agora, elas são apagadas deste aparelho.')).toBeVisible();
    await page.getByRole('button', { name: 'Sair sem salvar' }).click();
    await page.waitForURL(/\/login/);
    expect(await stored()).toBeNull();
    await login(page, 'aluno@exemplo.test');
    await page.goto(`/wods/${WOD_DRAFT}`);
    await expect(page.getByLabel('Título', { exact: true })).toHaveValue('Treino de segunda');
    await expect(page.getByText('Há alterações não salvas deste aparelho.')).toHaveCount(0);
  });
  test('erro na aba escondida: a aba Rx diz "com erro" e salvar abre a aba com o foco no campo', async ({ page }) => {
    await login(page, 'aluno@exemplo.test');
    await page.goto(`/wods/${WOD_DRAFT}`);
    await card(page).getByRole('tab', { name: 'Escalada' }).click();
    await page.getByLabel('Modalidade').selectOption('trio'); // 10 repetições no trio: erro no campo da aba Rx, que está escondida
    await expect(card(page).getByRole('tab', { name: 'Rx (com erro)' })).toHaveAttribute('aria-selected', 'false');
    await page.getByRole('button', { name: 'Salvar rascunho' }).click();
    await expect(card(page).getByLabel('Repetições')).toBeFocused();
    await expect(card(page).getByRole('tab', { name: 'Rx (com erro)' })).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByText('No trio, as repetições precisam ser divisíveis por 3. Use 12 em vez de 10.')).toBeVisible();
  });
});

test.describe('WOD: quadro e leitura', () => {
  test('o quadro separa Rx e escalada, ordena por tempo e mostra os nomes ao treinador', async ({ page }) => {
    await login(page, 'aluno@exemplo.test');
    await page.goto(`/wods/${WOD_PUBLISHED}`);
    await page.getByRole('link', { name: 'Ver quadro' }).click();
    await expect(page.getByRole('heading', { name: 'Quadro' })).toBeVisible();
    const rx = page.getByRole('region', { name: 'Rx' });
    await expect(rx.getByRole('row').nth(1)).toContainText('Carlos Exemplo');
    await expect(rx.getByRole('row').nth(1)).toContainText('1:00');
    await expect(rx.getByRole('row').nth(3)).toContainText('Bruna Exemplo');
    await expect(page.getByRole('region', { name: 'Escalada' })).toContainText('Diana Exemplo');
    await expect(rx).not.toContainText('Diana Exemplo');
  });
});

test.describe('360 px e alvos de toque', () => {
  test.use({ viewport: { width: 360, height: 740 } });
  const pages = ['/cohorts', `/cohorts/${COHORT_MORNING}`, '/wods', '/wods/new', `/wods/${WOD_DRAFT}`, `/wods/${WOD_PUBLISHED}`, `/wods/${WOD_PUBLISHED}/board`];
  for (const path of pages) {
    test(`${path} não rola na horizontal`, async ({ page }) => {
      await login(page, 'aluno@exemplo.test');
      await page.goto(path);
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      await expect(page.getByText('Carregando…')).toHaveCount(0);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
      expect(await overflow(page)).toBeLessThanOrEqual(0);
    });
  }
  test('o editor com a confirmação aberta e a turma nova não rolam na horizontal e os alvos têm 44 px', async ({ page }) => {
    await login(page, 'aluno@exemplo.test');
    await page.goto(`/wods/${WOD_DRAFT}`);
    await page.getByRole('button', { name: 'Publicar' }).click();
    await expect(page.getByRole('alertdialog')).toBeVisible();
    expect(await overflow(page)).toBeLessThanOrEqual(0);
    const small = await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('main button, main select, main input:not([type=checkbox]), main textarea, main [role=tab], main a[href]')]
      .filter((e) => e.offsetParent !== null && e.closest('[hidden]') === null)
      .map((e) => ({ tag: e.tagName, text: (e.textContent || e.getAttribute('aria-label') || e.id).slice(0, 40), h: Math.round(e.getBoundingClientRect().height), w: Math.round(e.getBoundingClientRect().width) }))
      .filter((r) => r.h < 44 || (r.tag === 'BUTTON' && r.w < 44)));
    expect(small).toEqual([]);
    await page.getByRole('button', { name: 'Cancelar' }).click();
    await page.goto('/cohorts');
    await page.getByRole('button', { name: 'Nova turma' }).click();
    await expect(page.getByLabel('Nome da turma')).toBeVisible();
    expect(await overflow(page)).toBeLessThanOrEqual(0);
  });
});

test.describe('estados de tela', () => {
  test('vazio: a lista de WOD arquivados está vazia', async ({ page }) => {
    await login(page, 'aluno@exemplo.test');
    await page.goto('/wods');
    await page.getByLabel('Estado').selectOption('archived');
    await expect(page.getByText('Nenhum WOD encontrado.')).toBeVisible();
  });
  test('carregando: mostra "Carregando…" enquanto a lista demora', async ({ page }) => {
    await login(page, 'aluno@exemplo.test');
    await page.route('**/bff/cohorts*', async (route) => { await new Promise((r) => setTimeout(r, 1000)); await route.continue(); });
    await page.goto('/cohorts');
    await expect(page.getByText('Carregando…')).toBeVisible();
    await expect(page.getByRole('link', { name: 'Turma da manhã' })).toBeVisible();
  });
  test('erro: falha do servidor mostra o alerta e "Tentar de novo" recupera', async ({ page, request }) => {
    await login(page, 'aluno@exemplo.test');
    await control(request, 'outage', { on: true });
    await page.goto('/wods');
    await expect(page.getByText('Não foi possível concluir. Tente de novo.').first()).toBeVisible();
    await control(request, 'outage', { on: false });
    await page.getByRole('button', { name: 'Tentar de novo' }).click();
    await expect(page.getByRole('link', { name: 'Treino de sexta' })).toBeVisible();
  });
  test('sem internet: trocar o filtro sem rede mostra "Você está sem internet."', async ({ page, context }) => {
    await login(page, 'aluno@exemplo.test');
    await page.goto('/wods');
    await expect(page.getByRole('link', { name: 'Treino de sexta' })).toBeVisible();
    await context.setOffline(true);
    await page.getByLabel('Estado').selectOption('draft');
    await expect(page.getByText('Você está sem internet.')).toBeVisible();
    await context.setOffline(false);
  });
  test('sem permissão: aluno que abre as telas recebe "Você não tem acesso a esta tela."', async ({ page }) => {
    await page.goto('/login');
    await page.getByLabel('E-mail').fill('aluno-app@exemplo.test');
    await page.getByLabel('Senha', { exact: true }).fill(PASSWORD);
    await page.getByRole('button', { name: 'Entrar' }).click();
    await page.waitForURL((u) => !u.pathname.startsWith('/login'));
    for (const path of ['/wods', '/cohorts', `/wods/${WOD_PUBLISHED}`]) {
      await page.goto(path);
      await expect(page.getByText('Você não tem acesso a esta tela.')).toBeVisible();
    }
  });
  test('sessão encerrada: a lista leva ao login com o aviso', async ({ page, request }) => {
    await login(page, 'aluno@exemplo.test');
    await page.goto('/wods');
    await expect(page.getByRole('link', { name: 'Treino de sexta' })).toBeVisible();
    await control(request, 'revoke');
    await page.getByLabel('Estado').selectOption('draft');
    await expect(page).toHaveURL(/\/login/);
  });
});
