import { expect, test, type APIRequestContext, type Page } from '@playwright/test';

const MOCK = 'http://127.0.0.1:4317';
const PASSWORD = 'senha-de-teste-10';
const V = (n: number) => `0190a000-0000-7000-8000-0000000b0${String(n).padStart(3, '0')}`;
const CLEAN = V(3); // aluno com autorização de saúde vigente, nada aberto
const WARN = V(4); // dois avisos e aluno sem a autorização
const RULE = V(5); // regra de segurança aberta
const PEND = V(6); // mudanças da IA sem decisão
const PUBLISHED = V(2);
const control = (request: APIRequestContext, path: string, data: object = {}) => request.post(`${MOCK}/__test/${path}`, { data });
const overflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
const requests = async (request: APIRequestContext) => (await (await request.get(`${MOCK}/__test/weeks-requests`)).json()) as { method: string; path: string; key: string }[];
test.beforeEach(async ({ request }) => { await control(request, 'reset'); });

async function login(page: Page, email = 'aluno@exemplo.test') {
  await page.goto('/login');
  await page.getByLabel('E-mail').fill(email);
  await page.getByLabel('Senha', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await page.waitForURL(/\/athletes$/);
}
const approve = (page: Page) => page.getByRole('button', { name: 'Aprovar e publicar' });

test.describe('"Aprovar" bloqueado nas quatro condições', () => {
  test('regra de segurança aberta: mostra a regra, não tem botão de ignorar e bloqueia', async ({ page }) => {
    await login(page);
    await page.goto(`/weeks/${RULE}/approve`);
    await expect(page.getByRole('heading', { name: 'Regras de segurança abertas' })).toBeVisible();
    await expect(page.getByText('Falta equipamento para este exercício.')).toBeVisible();
    await expect(page.getByText('Troque por Agachamento goblet.')).toBeVisible();
    await expect(approve(page)).toBeDisabled();
    await expect(page.getByRole('button', { name: /ignorar|aprovar assim mesmo/i })).toHaveCount(0);
  });

  test('mudança da IA sem decisão: bloqueia', async ({ page }) => {
    await login(page);
    await page.goto(`/weeks/${PEND}/approve`);
    await expect(page.getByText('Há 2 mudanças da IA sem decisão. Confirme ou reverta cada uma.')).toBeVisible();
    await expect(approve(page)).toBeDisabled();
  });

  test('aviso sem a sua caixa e restrições sem confirmar: só habilita com tudo marcado', async ({ page }) => {
    await login(page);
    await page.goto(`/weeks/${WARN}/approve`);
    await expect(approve(page)).toBeDisabled();
    await page.getByRole('checkbox', { name: /Confirmo o aviso: O volume do deload/ }).check();
    await expect(approve(page)).toBeDisabled(); // falta o outro aviso
    await page.getByRole('checkbox', { name: /Confirmo o aviso: Há carga em percentual/ }).check();
    await expect(approve(page)).toBeDisabled(); // faltam as restrições
    await expect(page.getByText('Falta a confirmação das restrições do aluno.')).toBeVisible();
    await page.getByRole('checkbox', { name: 'Confirmei com o aluno as restrições dele' }).check();
    await expect(approve(page)).toBeEnabled();
    expect(await page.locator('body').innerText()).not.toMatch(/les(ã|a)o/i);
  });
});

test.describe('aprovar e criar nova versão', () => {
  test('aprovar publica na hora, mostra "Publicada por" e o resumo; depois cria nova versão e abre o rascunho', async ({ page, request }) => {
    await login(page);
    await page.goto(`/weeks/${WARN}/approve`);
    await expect(page.getByText('Aprovar publica a semana para o aluno agora. Não existe desfazer.')).toBeVisible();
    await expect(page.getByText('1 subiu, 1 trocado, 3 iguais.').first()).toBeVisible();
    for (const box of await page.getByRole('checkbox').all()) await box.check();
    await approve(page).click();
    await expect(page.getByText('Semana publicada. O aluno já pode vê-la.')).toBeVisible();
    await expect(page.getByText(/^Publicada por Aluno Exemplo em \d{2}\/\d{2}\/\d{4} às \d{2}:\d{2}$/)).toBeVisible();
    await page.getByRole('button', { name: 'Criar nova versão' }).click();
    await expect(page).toHaveURL(/\/weeks\/0190a000/);
    await expect(page.getByText('Versão 2 · Rascunho · Progredir')).toBeVisible();
    await expect(page.getByText('Rascunho pronto')).toBeVisible();
    const posts = (await requests(request)).map((r) => r.path);
    expect(posts.filter((p) => p.endsWith('/approve'))).toHaveLength(1);
    expect(posts.filter((p) => p.endsWith('/new-version'))).toHaveLength(1);
  });

  test('a página de uma semana publicada mostra o banner e "Criar nova versão", sem a ação de aprovar', async ({ page }) => {
    await login(page);
    await page.goto(`/weeks/${PUBLISHED}`);
    await expect(page.getByText(/^Publicada por Treinador Exemplo em/)).toBeVisible();
    await expect(page.getByRole('button', { name: 'Criar nova versão' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Ir para a aprovação' })).toHaveCount(0);
    await page.goto(`/weeks/${PUBLISHED}/approve`);
    await expect(approve(page)).toHaveCount(0);
    await expect(page.getByText(/^Publicada por Treinador Exemplo em/)).toBeVisible();
  });

  test('clique duplo em "Aprovar" publica uma só vez', async ({ page, request }) => {
    await login(page);
    await page.goto(`/weeks/${CLEAN}/approve`);
    await expect(approve(page)).toBeEnabled();
    await approve(page).dblclick();
    await expect(page.getByText('Semana publicada. O aluno já pode vê-la.')).toBeVisible();
    expect((await requests(request)).filter((r) => r.path.endsWith('/approve'))).toHaveLength(1);
  });

  test('a resposta se perde: tocar de novo reenvia a mesma chave e publica uma só vez', async ({ page, request }) => {
    await login(page);
    await page.goto(`/weeks/${CLEAN}/approve`);
    await control(request, 'weeks-drop-next');
    await approve(page).click();
    await expect(page.getByRole('alert').filter({ hasText: 'Não foi possível concluir. Tente de novo.' })).toBeVisible();
    await approve(page).click();
    await expect(page.getByText('Semana publicada. O aluno já pode vê-la.')).toBeVisible();
    const posts = (await requests(request)).filter((r) => r.path.endsWith('/approve'));
    expect(posts).toHaveLength(2);
    expect(posts[1]!.key).toBe(posts[0]!.key);
    const state = (await (await request.get(`${MOCK}/__test/weeks-state`)).json()) as { versions: { id: string; state: string }[] };
    expect(state.versions.find((v) => v.id === CLEAN)!.state).toBe('published');
  });

  test('aprovar a versão nova arquiva a anterior e a lista mostra só a publicada', async ({ page }) => {
    await login(page);
    await page.goto(`/weeks/${PUBLISHED}`);
    await page.getByRole('button', { name: 'Criar nova versão' }).click();
    await expect(page.getByText('Versão 2 · Rascunho · Progredir')).toBeVisible();
    await page.getByRole('link', { name: 'Ir para a aprovação' }).click();
    await approve(page).click();
    await expect(page.getByText('Semana publicada. O aluno já pode vê-la.')).toBeVisible();
    await page.goto(`/weeks/${PUBLISHED}`);
    await expect(page.getByText('Versão 1 · Arquivada · Progredir')).toBeVisible();
  });
});

test.describe('tamanho, teclado e papel', () => {
  test('a 360 px a aprovação não tem rolagem horizontal', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    await login(page);
    for (const id of [WARN, RULE, PEND]) {
      await page.goto(`/weeks/${id}/approve`);
      await expect(page.getByRole('heading', { name: 'Aprovar semana' })).toBeVisible();
      await expect(approve(page)).toBeVisible();
      expect(await overflow(page)).toBeLessThanOrEqual(0);
    }
  });

  test('só com o teclado: marca cada aviso e aprova', async ({ page }) => {
    await login(page);
    await page.goto(`/weeks/${WARN}/approve`);
    await expect(approve(page)).toBeVisible();
    for (const box of await page.getByRole('checkbox').all()) { await box.focus(); await page.keyboard.press('Space'); }
    await expect(approve(page)).toBeEnabled();
    await approve(page).focus();
    await page.keyboard.press('Enter');
    await expect(page.getByText('Semana publicada. O aluno já pode vê-la.')).toBeVisible();
  });

  test('o administrador não vê as ações de aprovar nem de nova versão', async ({ page }) => {
    await login(page, 'admin@exemplo.test');
    for (const path of [`/weeks/${CLEAN}/approve`, `/weeks/${PUBLISHED}/approve`, `/weeks/${PUBLISHED}`]) {
      await page.goto(path);
      await expect(page.getByText('Você não tem acesso a esta tela.')).toBeVisible();
      await expect(page.getByRole('button', { name: /Aprovar e publicar|Criar nova versão/ })).toHaveCount(0);
    }
  });
});
