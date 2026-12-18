import { expect, test, type APIRequestContext, type Page } from '@playwright/test';

const MOCK = 'http://127.0.0.1:4317';
const PASSWORD = 'senha-de-teste-10';
const control = (request: APIRequestContext, path: string, data: object = {}) => request.post(`${MOCK}/__test/${path}`, { data });
const overflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
const BACK_SQUAT = '0190a000-0000-7000-8000-00000000f001';
const TEAM_ROW = '0190a000-0000-7000-8000-00000000f020';
test.beforeEach(async ({ request }) => { await control(request, 'reset'); });

async function login(page: Page, email: string) {
  await page.goto('/login');
  await page.getByLabel('E-mail').fill(email);
  await page.getByLabel('Senha', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await page.waitForURL(/\/athletes$/);
}
const names = (page: Page) => page.getByRole('row').locator('a').allTextContents();

async function fillForm(page: Page, name: string) {
  await page.getByLabel('Nome').fill(name);
  await page.getByLabel('Padrão de movimento').selectOption('pull_h');
  await page.getByLabel('Tipo', { exact: true }).selectOption('strength');
}

test.describe('lista', () => {
  test('o menu mostra "Catálogo" e a lista traz os exercícios da plataforma e da equipe, com etiquetas', async ({ page }) => {
    await login(page, 'aluno@exemplo.test'); // este usuário falso é treinador
    await page.getByRole('navigation', { name: 'Navegação principal' }).getByRole('link', { name: 'Catálogo' }).click();
    await expect(page).toHaveURL(/\/catalog$/);
    await expect(page.getByRole('table', { name: 'Lista de exercícios' })).toBeVisible();
    expect(await names(page)).toContain('Agachamento costas');
    expect(await names(page)).toContain('Remada da equipe');
    expect(await names(page)).not.toContain('Exercício antigo');
    await expect(page.getByRole('row').filter({ hasText: 'Remada da equipe' })).toContainText('Equipe');
    await expect(page.getByRole('row').filter({ hasText: 'Agachamento costas' })).toContainText('Plataforma');
    await page.getByLabel('Mostrar arquivados').check();
    await expect(page.getByRole('row').filter({ hasText: 'Exercício antigo' })).toContainText('Arquivado');
  });
  test('busca, filtros de padrão, tipo e equipamento, e "Carregar mais"', async ({ page, request }) => {
    await control(request, 'seed-exercises', { count: 60 });
    await login(page, 'admin@exemplo.test');
    await page.goto('/catalog');
    await expect(page.getByRole('row').locator('a')).toHaveCount(50);
    await page.getByRole('button', { name: 'Carregar mais' }).click();
    await expect(page.getByRole('row').locator('a')).toHaveCount(69);
    await expect(page.getByRole('button', { name: 'Carregar mais' })).toHaveCount(0);
    await page.getByLabel('Buscar por nome').fill('AGÁCHAMENTO');
    await expect(page.getByRole('row').locator('a')).toHaveCount(3);
    await page.getByLabel('Equipamento').selectOption('kettlebell');
    await expect(page.getByRole('row').locator('a')).toHaveCount(1);
    await page.getByLabel('Equipamento').selectOption('');
    await page.getByLabel('Padrão de movimento').selectOption('hinge');
    await expect(page.getByRole('row').locator('a')).toHaveCount(0);
    await expect(page.getByText('Nenhum exercício encontrado.')).toBeVisible();
    await page.getByLabel('Buscar por nome').fill('');
    await expect(page.getByRole('row').locator('a')).toHaveCount(2);
    await page.getByLabel('Tipo', { exact: true }).selectOption('cardio');
    await expect(page.getByText('Nenhum exercício encontrado.')).toBeVisible();
  });
  test('ao voltar do exercício para a lista, a busca e os filtros continuam', async ({ page }) => {
    await login(page, 'admin@exemplo.test');
    await page.goto('/catalog');
    await page.getByLabel('Buscar por nome').fill('agach');
    await page.getByLabel('Tipo', { exact: true }).selectOption('strength');
    await expect(page.getByRole('row').locator('a')).toHaveCount(2);
    await page.getByRole('link', { name: 'Agachamento costas' }).click();
    await expect(page.getByRole('heading', { name: 'Agachamento costas' })).toBeVisible();
    await page.getByRole('link', { name: 'Voltar para a lista' }).click(); // pelo link da tela
    await expect(page.getByLabel('Buscar por nome')).toHaveValue('agach');
    await expect(page.getByLabel('Tipo', { exact: true })).toHaveValue('strength');
    await expect(page.getByRole('row').locator('a')).toHaveCount(2);
    await page.getByRole('link', { name: 'Agachamento costas' }).click();
    await expect(page.getByRole('heading', { name: 'Agachamento costas' })).toBeVisible();
    await page.goBack(); // pelo botão Voltar do navegador
    await expect(page.getByLabel('Buscar por nome')).toHaveValue('agach');
    await expect(page.getByLabel('Tipo', { exact: true })).toHaveValue('strength');
  });
});

test.describe('exercício da plataforma', () => {
  test('não mostra ação de alterar; "Criar cópia" abre o formulário com o nome acrescido de " (equipe)"', async ({ page }) => {
    await login(page, 'aluno@exemplo.test');
    await page.goto(`/catalog/${BACK_SQUAT}`);
    await expect(page.getByRole('heading', { name: 'Agachamento costas' })).toBeVisible();
    await expect(page.getByText('Exercício da plataforma. Para mudar, crie um para a sua equipe.')).toBeVisible();
    for (const n of ['Editar', 'Arquivar', 'Definir substitutos']) await expect(page.getByRole('button', { name: n })).toHaveCount(0);
    await page.getByRole('link', { name: 'Criar cópia' }).click();
    await expect(page).toHaveURL(new RegExp(`/catalog/new\\?copy=${BACK_SQUAT}$`));
    await expect(page.getByLabel('Nome')).toHaveValue('Agachamento costas (equipe)');
    await expect(page.getByRole('checkbox', { name: 'Joelho' })).toBeChecked();
    await page.getByRole('button', { name: 'Salvar' }).click();
    await expect(page.getByRole('heading', { name: 'Agachamento costas (equipe)' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Editar' })).toBeVisible();
  });
  test('"Ver vídeo" sempre aparece, abre a busca em outra aba e protege a janela de origem', async ({ page }) => {
    await login(page, 'aluno@exemplo.test');
    await page.goto(`/catalog/${BACK_SQUAT}`);
    const link = page.getByRole('link', { name: /Ver vídeo/ });
    await expect(link).toHaveAttribute('href', 'https://www.youtube.com/results?search_query=back%20squat%20execucao');
    await expect(link).toHaveAttribute('target', '_blank');
    await expect(link).toHaveAttribute('rel', 'noopener noreferrer');
  });
});

test.describe('exercício da equipe', () => {
  test('treinador cria, vê o erro de nome repetido, edita, define o substituto e arquiva', async ({ page }) => {
    await login(page, 'aluno@exemplo.test');
    await page.goto('/catalog');
    await page.getByRole('link', { name: 'Novo exercício' }).click();
    await fillForm(page, 'Remada Nova Exemplo');
    const save = page.getByRole('button', { name: 'Salvar' });
    await expect(save).toBeDisabled(); // sem região do corpo
    await expect(page.getByText(/Marque ao menos uma região/)).toBeVisible();
    await page.getByRole('checkbox', { name: 'Parte alta das costas' }).check();
    await page.getByRole('checkbox', { name: 'Halteres' }).check();
    await expect(save).toBeEnabled();
    await page.getByLabel('Nome').fill('AGACHAMENTO LIVRE'); // nome de exercício da plataforma
    await save.click();
    await expect(page.getByText('Já existe um exercício com este nome.')).toBeVisible();
    await page.getByLabel('Nome').fill('Remada Nova Exemplo');
    await page.getByLabel('Consulta de vídeo').fill('é'); // curto demais mesmo depois de corrigido
    await save.click();
    await expect(page.getByText(/A consulta de vídeo deve ter só letras sem acento/)).toBeVisible();
    await page.getByLabel('Consulta de vídeo').fill('');
    await save.click();
    await expect(page.getByRole('heading', { name: 'Remada Nova Exemplo' })).toBeVisible();
    await expect(page.getByText('remada nova exemplo execucao')).toBeVisible();
    await page.getByRole('button', { name: 'Editar' }).click();
    await page.getByLabel('Nome').fill('Remada Renomeada Exemplo');
    await page.getByRole('button', { name: 'Salvar' }).click();
    await expect(page.getByRole('heading', { name: 'Remada Renomeada Exemplo' })).toBeVisible();
    await expect(page.getByText('Exercício salvo.')).toBeVisible();
    await page.getByRole('button', { name: 'Definir substitutos' }).click();
    await page.getByLabel('Buscar substituto para a falta de Halteres').fill('livre');
    await page.getByLabel('Substituto para a falta de Halteres', { exact: true }).selectOption({ label: 'Agachamento livre' });
    await page.getByRole('button', { name: 'Salvar substitutos' }).click();
    await expect(page.getByText('Substitutos salvos.')).toBeVisible();
    await expect(page.getByText(/Sem Halteres, usar/)).toBeVisible();
    await expect(page.getByRole('link', { name: 'Agachamento livre' })).toBeVisible();
    await page.getByRole('button', { name: 'Arquivar' }).click();
    await expect(page.getByRole('alertdialog')).toContainText('Ele deixa de entrar em semanas novas.');
    await page.getByRole('button', { name: 'Confirmar arquivamento' }).click();
    await expect(page.getByText('Exercício arquivado.')).toBeVisible();
    await expect(page.getByText('Arquivado', { exact: true })).toBeVisible();
    await page.reload();
    await expect(page.getByText('Arquivado', { exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Arquivar' })).toHaveCount(0);
  });
  test('a busca de substituto não oferece o próprio exercício e grava o escolhido', async ({ page }) => {
    await login(page, 'aluno@exemplo.test');
    await page.goto(`/catalog/${TEAM_ROW}`);
    await page.getByRole('button', { name: 'Definir substitutos' }).click();
    await page.getByLabel('Buscar substituto para a falta de Halteres').fill('remada');
    await expect(page.getByRole('option', { name: 'Remada da equipe' })).toHaveCount(0); // a própria não aparece
    await page.getByLabel('Buscar substituto para a falta de Halteres').fill('goblet');
    await page.getByLabel('Substituto para a falta de Halteres', { exact: true }).selectOption({ label: 'Agachamento goblet' });
    await page.getByRole('button', { name: 'Salvar substitutos' }).click();
    await expect(page.getByText('Substitutos salvos.')).toBeVisible(); // goblet não exige halteres: vale
  });
});

test.describe('sem permissão e outros estados', () => {
  test('aluno que abre /catalog vê "sem permissão", sem dado e sem item no menu', async ({ page }) => {
    await login(page, 'aluno-app@exemplo.test');
    await expect(page.getByRole('link', { name: 'Catálogo' })).toHaveCount(0);
    await page.goto('/catalog');
    await expect(page.getByText('Você não tem acesso a esta tela.')).toBeVisible();
    await expect(page.getByText('Agachamento costas')).toHaveCount(0);
    await page.goto(`/catalog/${BACK_SQUAT}`);
    await expect(page.getByText('Você não tem acesso a esta tela.')).toBeVisible();
    await page.goto('/catalog/new');
    await expect(page.getByText('Você não tem acesso a esta tela.')).toBeVisible();
  });
  test('exercício que não existe mostra "Exercício não encontrado"', async ({ page }) => {
    await login(page, 'admin@exemplo.test');
    await page.goto(`/catalog/${crypto.randomUUID()}`);
    await expect(page.getByText('Exercício não encontrado')).toBeVisible();
    await expect(page.getByRole('link', { name: 'Voltar para a lista' })).toHaveCount(1);
  });
  test('API fora do ar mostra o erro com "Tentar de novo"', async ({ page, request }) => {
    await login(page, 'admin@exemplo.test');
    await control(request, 'outage', { on: true });
    await page.goto('/catalog');
    await expect(page.getByText('Não foi possível concluir. Tente de novo.').first()).toBeVisible();
    await control(request, 'outage', { on: false });
    await page.getByRole('button', { name: 'Tentar de novo' }).first().click();
    await expect(page.getByRole('table', { name: 'Lista de exercícios' })).toBeVisible();
  });
  test('as páginas não usam o atributo style e não violam a CSP', async ({ page }) => {
    const errors: string[] = [];
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
    await login(page, 'aluno@exemplo.test');
    for (const [url, ready] of [['/catalog', 'table'], [`/catalog/${TEAM_ROW}`, 'button'], ['/catalog/new', 'checkbox']] as const) {
      await page.goto(url);
      await expect(page.getByRole(ready).first()).toBeVisible();
      expect(await page.locator('main [style]').count()).toBe(0);
    }
    expect(errors.filter((e) => /Content Security Policy|CSP/i.test(e))).toEqual([]);
  });
});

test.describe('360 px e só com teclado', () => {
  test.use({ viewport: { width: 360, height: 740 } });
  test('lista, detalhe e formulário cabem sem rolagem horizontal; alvos de 44 px', async ({ page }) => {
    await login(page, 'aluno@exemplo.test');
    await page.goto('/catalog');
    await expect(page.getByRole('link', { name: 'Agachamento costas' })).toBeVisible();
    await page.waitForLoadState('networkidle');
    expect(await overflow(page)).toBeLessThanOrEqual(0);
    for (const loc of [page.getByLabel('Buscar por nome'), page.getByLabel('Tipo', { exact: true }), page.getByRole('link', { name: 'Agachamento costas' })]) expect((await loc.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    await page.goto(`/catalog/${TEAM_ROW}`);
    await expect(page.getByRole('button', { name: 'Editar' })).toBeVisible();
    await page.waitForLoadState('networkidle');
    expect(await overflow(page)).toBeLessThanOrEqual(0);
    await page.getByRole('button', { name: 'Definir substitutos' }).click();
    await expect(page.getByLabel('Substituto para a falta de Halteres', { exact: true })).toBeVisible();
    expect(await overflow(page)).toBeLessThanOrEqual(0);
    await page.goto('/catalog/new');
    await expect(page.getByRole('checkbox', { name: 'Joelho' })).toBeVisible();
    await page.waitForLoadState('networkidle');
    expect(await overflow(page)).toBeLessThanOrEqual(0);
    for (const b of await page.getByRole('button').all()) if (await b.isVisible()) expect((await b.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  });
  test('criar um exercício só com o teclado', async ({ page }) => {
    await login(page, 'aluno@exemplo.test');
    await page.goto('/catalog/new');
    await page.getByLabel('Nome').focus();
    await page.keyboard.type('Remada Teclado Exemplo');
    await page.keyboard.press('Tab');
    await page.keyboard.type('Puxar na horizontal'); // seleciona pelo texto da opção
    await page.keyboard.press('Tab');
    await page.keyboard.type('Força');
    await expect(page.getByLabel('Padrão de movimento')).toHaveValue('pull_h');
    await expect(page.getByLabel('Tipo', { exact: true })).toHaveValue('strength');
    const neck = page.getByRole('checkbox', { name: 'Pescoço' });
    let tabs = 0;
    while (!(await neck.evaluate((el) => el === document.activeElement)) && tabs < 3) { await page.keyboard.press('Tab'); tabs += 1; }
    console.log(`Tab até a primeira região: ${tabs}`);
    await expect(neck).toBeFocused();
    await page.keyboard.press('Space');
    await expect(neck).toBeChecked();
    await expect(page.getByRole('button', { name: 'Salvar' })).toBeEnabled();
    await page.getByRole('button', { name: 'Salvar' }).focus();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('heading', { name: 'Remada Teclado Exemplo' })).toBeVisible();
  });
});
