import { expect, test, type APIRequestContext, type Page } from '@playwright/test';

const MOCK = 'http://127.0.0.1:4317';
const PASSWORD = 'senha-de-teste-10';
const V = '0190a000-0000-7000-8000-0000000e0001';
const PUBLISHED = '0190a000-0000-7000-8000-0000000e0002';
const GENERATING = '0190a000-0000-7000-8000-0000000e0003';
const FAILED = '0190a000-0000-7000-8000-0000000e0004';
const control = (request: APIRequestContext, path: string, data: object = {}) => request.post(`${MOCK}/__test/${path}`, { data });
const overflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
test.beforeEach(async ({ request }) => { await control(request, 'reset'); });

async function login(page: Page) {
  await page.goto('/login');
  await page.getByLabel('E-mail').fill('aluno@exemplo.test'); // este usuário falso é treinador
  await page.getByLabel('Senha', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await page.waitForURL(/\/athletes$/);
}
async function openWeek(page: Page, id = V, heading = 'Revisão da semana') {
  await login(page);
  await page.goto(`/weeks/${id}/review`); // o endereço antigo leva à página da semana
  await expect(page).toHaveURL(new RegExp(`/weeks/${id}$`));
  await expect(page.getByRole('heading', { name: heading })).toBeVisible();
}
const save = (page: Page) => page.getByRole('button', { name: 'Salvar semana' }).click();
async function editSets(page: Page, name: string, sets: string) {
  await page.getByRole('button', { name: `Editar ${name}` }).click();
  await page.getByLabel('Séries', { exact: true }).fill(sets);
  await page.getByRole('button', { name: 'Aplicar ao rascunho' }).click();
}

test.describe('leitura, validação e teclado (360 px)', () => {
  test.use({ viewport: { width: 360, height: 740 } });
  test('abas de dia por teclado, linhas por dia, erros sem exceção e avisos, sem rolagem horizontal', async ({ page }) => {
    await openWeek(page);
    const tabs = page.getByRole('tab');
    await expect(tabs).toHaveCount(3);
    await expect(tabs.nth(1)).toContainText('14 de 13 linhas');
    await expect(tabs.nth(1)).toContainText('acima do limite');
    await expect(tabs.nth(2)).toContainText('13 de 13 linhas');
    await expect(tabs.nth(2)).toContainText('página cheia');
    const errors = page.getByRole('region', { name: /Erros que bloqueiam a aprovação/ });
    await expect(errors).toContainText('R07');
    await expect(errors).toContainText('Corte um acessório ou divida o dia em Parte 1 e Parte 2.');
    await expect(errors).toContainText('R12');
    await expect(errors.getByRole('checkbox')).toHaveCount(0); // não existe exceção para erro
    const warnings = page.getByRole('region', { name: /^Avisos/ });
    await expect(warnings).toContainText('W02');
    await expect(warnings).toContainText('Você confirma cada um na tela de aprovação.');
    await tabs.nth(0).focus();
    await page.keyboard.press('ArrowRight');
    await expect(tabs.nth(1)).toBeFocused();
    await expect(tabs.nth(1)).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByRole('heading', { name: /^Dia 2/ })).toBeVisible();
    await page.keyboard.press('End');
    await expect(page.getByRole('heading', { name: /^Dia 3/ })).toBeVisible();
    expect(await overflow(page)).toBeLessThanOrEqual(0);
    await page.getByRole('button', { name: 'Editar Agachamento livre' }).first().click();
    await expect(page.getByRole('dialog')).toBeVisible();
    expect(await overflow(page)).toBeLessThanOrEqual(0);
    for (let i = 0; i < 40; i += 1) await page.keyboard.press('Tab');
    expect(await page.evaluate(() => document.activeElement?.closest('[role="dialog"]') !== null)).toBe(true); // o foco não sai do editor
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toHaveCount(0);
  });
  test('legenda e filtro mostram as 7 categorias, com texto', async ({ page }) => {
    await openWeek(page);
    await page.getByText('Legenda das mudanças').click();
    await expect(page.getByRole('list', { name: 'Legenda das mudanças' }).getByRole('listitem')).toHaveCount(7);
    const filter = page.getByRole('group', { name: 'Filtrar por mudança' });
    await expect(filter.getByRole('button')).toHaveCount(8);
    await filter.getByRole('button', { name: /^Trocado/ }).click();
    await expect(page.getByRole('tabpanel').getByText('Agachamento goblet')).toBeVisible();
    await expect(page.getByRole('tabpanel').getByText('Agachamento costas')).toHaveCount(0);
    await filter.getByRole('button', { name: 'Todas' }).click();
    await expect(page.getByRole('tabpanel').getByText('Agachamento costas')).toBeVisible();
    await expect(page.getByText('Saiu: Flexão de braço')).toBeVisible();
  });
  test('"Ir ao item" leva ao item com o foco no campo certo; todos os tipos de violação aparecem', async ({ page, request }) => {
    await control(request, 'week-inject-all');
    await openWeek(page);
    const errors = page.getByRole('region', { name: /Erros que bloqueiam a aprovação/ });
    const warnings = page.getByRole('region', { name: /^Avisos/ });
    for (const r of ['R01', 'R02', 'R03', 'R04', 'R05', 'R06', 'R07', 'R09', 'R11', 'R12']) await expect(errors).toContainText(r);
    for (const r of ['W01', 'W02', 'W03', 'W04', 'W05']) await expect(warnings).toContainText(r);
    await expect(errors).toContainText('Troque por Agachamento goblet.');
    await errors.getByRole('button', { name: /^Ir ao item: R05/ }).click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Trocar exercício' })).toBeFocused();
    await page.keyboard.press('Escape');
    await errors.getByRole('button', { name: /^Ir ao item: R11/ }).click();
    await expect(page.getByLabel('Repetições')).toBeFocused();
  });
});

test.describe('editar, salvar e não perder o texto', () => {
  test.use({ viewport: { width: 360, height: 740 } });
  test('salvar usa a versão devolvida e a revisão nova', async ({ page }) => {
    await openWeek(page);
    await editSets(page, 'Agachamento goblet', '4');
    await expect(page.getByText('Você tem alterações que ainda não foram salvas.')).toBeVisible();
    await save(page);
    await expect(page.getByText('Semana salva. Revisão 4.')).toBeVisible();
    await expect(page.getByText('4 x 10').first()).toBeVisible();
    await expect(page.getByText('Revisão 4', { exact: false }).first()).toBeVisible();
    expect(await overflow(page)).toBeLessThanOrEqual(0);
  });
  test('conflito de revisão mostra o que mudou do outro lado, guarda o texto e deixa escolher', async ({ page, request }) => {
    await openWeek(page);
    await editSets(page, 'Agachamento goblet', '4');
    await control(request, 'week-external-save', { versionId: V, sets: 6 });
    await save(page);
    const panel = page.getByRole('alert').filter({ hasText: 'A semana foi alterada em outra tela.' });
    await expect(panel).toBeVisible();
    await expect(panel).toContainText('Agachamento costas · 5 x 5');
    await expect(panel).toContainText('Agachamento costas · 6 x 5');
    await panel.getByText('Copiar o meu texto').click();
    await expect(panel.getByLabel('O seu texto, em texto simples')).toHaveValue(/Agachamento goblet · 4 x 10/);
    expect(await overflow(page)).toBeLessThanOrEqual(0);
    await panel.getByRole('button', { name: 'Manter o meu texto sobre a versão atual' }).click();
    await expect(page.getByText('Seu texto foi mantido sobre a versão atual. Confira e salve.')).toBeVisible();
    await save(page);
    await expect(page.getByText('Semana salva. Revisão 5.')).toBeVisible();
    await expect(page.getByText('4 x 10').first()).toBeVisible();
  });
  test('queda de rede depois de gravar: o texto fica, e a nova tentativa usa a mesma chave e não grava duas vezes', async ({ page, request }) => {
    await openWeek(page);
    await editSets(page, 'Agachamento goblet', '4');
    await control(request, 'week-drop-next-save', { stored: true });
    await save(page);
    await expect(page.getByRole('alert').filter({ hasText: 'O que você digitou continua na tela.' })).toBeVisible();
    await expect(page.getByText('4 x 10').first()).toBeVisible();
    await save(page);
    await expect(page.getByText('Semana salva. Revisão 4.')).toBeVisible(); // a resposta guardada pela chave; sem conflito
    const log = await (await control(request, 'week-idempotency')).json() as { kind: string; key: string }[];
    const keys = log.filter((l) => l.kind === 'content').map((l) => l.key);
    expect(keys).toHaveLength(2);
    expect(keys[0]).toBe(keys[1]);
  });
  test('sem internet ao salvar: avisa e mantém o texto', async ({ page, context }) => {
    await openWeek(page);
    await editSets(page, 'Agachamento goblet', '4');
    await context.setOffline(true);
    await save(page);
    await expect(page.getByRole('alert').filter({ hasText: 'Você está sem internet.' })).toContainText('O que você digitou continua na tela.');
    await expect(page.getByText('4 x 10').first()).toBeVisible();
    await context.setOffline(false);
  });
  test('sessão encerrada ao salvar: volta ao login e o texto fica guardado para restaurar', async ({ page, request }) => {
    await openWeek(page);
    await editSets(page, 'Agachamento goblet', '4');
    await control(request, 'revoke');
    await save(page);
    await page.waitForURL(/\/login/);
    await login(page);
    await page.goto(`/weeks/${V}/review`);
    await expect(page.getByText('Há alterações não salvas deste aparelho.')).toBeVisible();
    await page.getByRole('button', { name: 'Restaurar o que eu digitei' }).click();
    await expect(page.getByText('4 x 10').first()).toBeVisible();
  });
  test('sair com alteração não salva pede confirmação', async ({ page }) => {
    await openWeek(page);
    await editSets(page, 'Agachamento goblet', '4');
    await page.getByRole('link', { name: 'Alunos' }).click();
    await expect(page.getByRole('heading', { name: 'Sair sem salvar?' })).toBeVisible();
    await expect(page).toHaveURL(new RegExp(`/weeks/${V}$`));
    await page.getByRole('button', { name: 'Continuar editando' }).click();
    await expect(page.getByRole('heading', { name: 'Sair sem salvar?' })).toHaveCount(0);
    await page.getByRole('link', { name: 'Alunos' }).click();
    await page.getByRole('button', { name: 'Sair sem salvar' }).click();
    await expect(page).toHaveURL(/\/athletes$/);
  });
});

test.describe('decisões sobre as mudanças da IA', () => {
  test('confirmar um item e reverter outro, por item', async ({ page }) => {
    await openWeek(page);
    await expect(page.getByText('Mudanças da IA para decidir (2)')).toBeVisible();
    await expect(page.getByText('Antes: 78 % → Agora: 80 %').first()).toBeVisible();
    await page.getByRole('button', { name: 'Confirmar a mudança de Agachamento costas' }).click();
    await expect(page.getByText('Mudanças da IA para decidir (1)')).toBeVisible();
    await page.getByRole('button', { name: 'Reverter a mudança de Levantamento terra' }).click();
    await expect(page.getByText('Nenhuma mudança da IA para decidir.')).toBeVisible();
    await expect(page.getByText('Mudança confirmada')).toBeVisible();
    await expect(page.getByText('Mudança revertida')).toBeVisible();
    await expect(page.getByRole('region', { name: /Erros que bloqueiam a aprovação/ })).not.toContainText('R12');
  });
  test('em lote, com a quantidade à vista e confirmação; reverter devolve o valor de antes', async ({ page }) => {
    await openWeek(page);
    await page.getByRole('button', { name: 'Reverter todas (2)' }).click();
    await expect(page.getByText(/Reverter 2 mudanças\?/)).toBeVisible();
    await page.getByRole('button', { name: 'Sim' }).click();
    await expect(page.getByText('2 decisões gravadas.')).toBeVisible();
    await expect(page.getByText('78 % do 1RM').first()).toBeVisible();
  });
});

test.describe('geração por IA, semana vazia e leitura apenas', () => {
  test('enquanto a IA gera, a edição fica travada; ao terminar, libera sozinha', async ({ page, request }) => {
    await openWeek(page, GENERATING, 'Semana de 28/12/2026'); // enquanto a IA monta, a página mostra a espera, e a revisão ainda não aparece
    await expect(page.getByText('A IA está montando a semana. Isso leva até 90 segundos.')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Salvar semana' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: /^Editar / })).toHaveCount(0);
    await control(request, 'week-finish-generation');
    await expect(page.getByRole('heading', { name: 'Revisão da semana' })).toBeVisible({ timeout: 8000 });
    await expect(page.getByRole('button', { name: /^Editar / }).first()).toBeVisible();
    await expect(page.getByRole('link', { name: 'Ir para a aprovação' })).toHaveAttribute('href', `/weeks/${GENERATING}/approve`); // validação limpa e sem pendência
  });
  test('IA que falhou libera o editor com a semana vazia: dia, bloco e exercício pela busca', async ({ page }) => {
    await openWeek(page, FAILED);
    await expect(page.getByText('A IA não conseguiu montar esta semana.')).toBeVisible();
    await page.getByRole('button', { name: 'Adicionar o dia 1' }).click();
    await page.getByRole('button', { name: 'Adicionar bloco' }).click();
    await expect(page.getByLabel('Buscar exercício')).toBeFocused();
    await page.getByLabel('Buscar exercício').fill('agacha');
    await expect(page.getByRole('button', { name: 'Escolher Agachamento livre' })).toBeVisible();
    await page.getByRole('button', { name: 'Escolher Agachamento goblet' }).click();
    await page.getByLabel('Séries', { exact: true }).fill('3');
    await page.getByLabel('Repetições').fill('8');
    await page.getByRole('button', { name: 'Aplicar e adicionar outro' }).click();
    await expect(page.getByLabel('Buscar exercício')).toBeFocused();
    await expect(page.getByLabel('Séries', { exact: true })).toHaveValue('');
    await expect(page.getByRole('button', { name: 'Voltar ao treino', exact: true })).toBeVisible();
    await expect(page.getByText('1 exercício adicionado ao rascunho.')).toBeVisible();
    await page.getByLabel('Buscar exercício').fill('terra');
    await page.getByRole('button', { name: 'Escolher Levantamento terra' }).click();
    await expect(page.getByText('Corrija os campos indicados.')).toHaveCount(0);
    await page.getByLabel('Séries', { exact: true }).fill('4');
    await page.getByLabel('Repetições').fill('6');
    await page.getByRole('button', { name: 'Finalizar e voltar ao treino' }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await save(page);
    await expect(page.getByText('Semana salva. Revisão 2.')).toBeVisible();
    await expect(page.getByText('3 x 8')).toBeVisible();
    await expect(page.getByText('4 x 6')).toBeVisible();
  });
  test('versão publicada é só leitura', async ({ page }) => {
    await openWeek(page, PUBLISHED);
    await expect(page.getByText(/Esta semana está publicada/)).toBeVisible();
    await expect(page.getByRole('button', { name: /^Editar / })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Salvar semana' })).toHaveCount(0);
  });
  test('versão que não existe mostra o estado de vazio', async ({ page }) => {
    await login(page);
    await page.goto('/weeks/0190a000-0000-7000-8000-0000000e0099/review');
    await expect(page.getByText('Semana não encontrada')).toBeVisible();
  });
});

test.describe('aprovação', () => {
  test('o link só abre com a validação limpa e sem mudança pendente', async ({ page }) => {
    await openWeek(page);
    await expect(page.getByRole('link', { name: 'Ir para a aprovação' })).toHaveCount(0);
    await expect(page.getByText('Corrija os erros antes de aprovar.').or(page.getByText('Decida as mudanças da IA antes de aprovar.'))).toBeVisible();
  });
});

test('treinador escolhe e salva o descanso entre séries de um exercício', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await openWeek(page);
  const edit = page.getByRole('button', { name: 'Editar Agachamento goblet' });
  await edit.click();
  const field = page.getByLabel('Descanso entre séries (segundos)', { exact: true }).filter({ visible: true }).and(page.locator('input'));
  await page.getByRole('button', { name: '90 s', exact: true }).click();
  await expect(field).toHaveValue('90');
  await field.fill('75');
  await page.getByRole('button', { name: 'Aplicar ao rascunho' }).click();
  await save(page);
  await expect(page.getByText('Semana salva. Revisão 4.')).toBeVisible();
  await page.reload();
  await expect(page.getByText(/Descanso de 75 s/)).toBeVisible();
  await edit.click();
  await expect(field).toHaveValue('75');
  expect(await overflow(page)).toBeLessThanOrEqual(0);
});
