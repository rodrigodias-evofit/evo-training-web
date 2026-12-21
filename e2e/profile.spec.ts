import { expect, test, type APIRequestContext, type Page } from '@playwright/test';

const MOCK = 'http://127.0.0.1:4317';
const PASSWORD = 'senha-de-teste-10';
const control = (request: APIRequestContext, path: string, data: object = {}) => request.post(`${MOCK}/__test/${path}`, { data });
const overflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
const D2 = '0190a000-0000-7000-8000-0000000000d2'; // saúde ativa; treinador "aluno@"
const D3 = '0190a000-0000-7000-8000-0000000000d3'; // saúde revogada
const SENTINEL = 'NOTA-SENTINELA-E2E';
const CONSENT_TEXT = 'Sem a autorização do aluno, o sistema não mostra nem guarda lesão. Confirme as restrições direto com o aluno.';
test.beforeEach(async ({ request }) => { await control(request, 'reset'); });

async function login(page: Page, email: string) {
  await page.goto('/login');
  await page.getByLabel('E-mail').fill(email);
  await page.getByLabel('Senha', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await page.waitForURL(/\/athletes$/);
}
const open = async (page: Page, id: string) => {
  await page.goto(`/athletes/${id}/profile`);
  await expect(page.getByRole('heading', { name: 'Ficha do aluno' })).toBeVisible();
};
const yesterday = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(Date.now() - 86_400_000));
const sec = (page: Page, name: string) => page.getByRole('region', { name });

test.describe('ficha', () => {
  test('o treinador chega pelo link "Ficha", vê o aviso de ficha incompleta, preenche, salva e a ficha completa fica gravada', async ({ page }) => {
    await login(page, 'aluno@exemplo.test');
    await page.goto(`/athletes/${D2}`);
    await page.getByRole('link', { name: 'Ficha', exact: true }).click();
    const ficha = sec(page, 'Ficha');
    await expect(ficha.getByText('Ficha incompleta: falta objetivo, nível, dias por semana, minutos por treino.')).toBeVisible();
    await expect(ficha.getByText('O aluno pode atualizar esta lista no app. Se nenhum item estiver marcado, o sistema usa só o peso do corpo.')).toBeVisible();
    await expect(ficha.getByRole('checkbox')).toHaveCount(17);
    await ficha.getByLabel('Objetivo').selectOption('strength');
    await ficha.getByLabel('Nível').selectOption('beginner');
    await ficha.getByLabel('Dias por semana').fill('3');
    await ficha.getByLabel('Minutos por treino').fill('60');
    await ficha.getByRole('checkbox', { name: 'Barra', exact: true }).check();
    await ficha.getByRole('button', { name: 'Salvar ficha' }).click();
    await expect(ficha.getByText('Ficha salva.')).toBeVisible();
    await expect(ficha.getByText(/Ficha incompleta/)).toHaveCount(0);
    await page.reload();
    await expect(sec(page, 'Ficha').getByLabel('Objetivo')).toHaveValue('strength');
    await expect(sec(page, 'Ficha').getByRole('checkbox', { name: 'Barra', exact: true })).toBeChecked();
  });
  test('dois treinadores: se a ficha mudou, nada é gravado, os valores do outro aparecem e o texto fica', async ({ page, request }) => {
    await login(page, 'aluno@exemplo.test');
    await open(page, D2);
    const ficha = sec(page, 'Ficha');
    await ficha.getByLabel('Dias por semana').fill('4');
    await control(request, 'profile', { athleteId: D2, patch: { goal: 'hypertrophy', daysPerWeek: 6 } });
    await ficha.getByRole('button', { name: 'Salvar ficha' }).click();
    await expect(ficha.getByText(/Outra pessoa alterou a ficha/)).toBeVisible();
    await expect(ficha.getByText(/Objetivo: Hipertrofia/)).toBeVisible();
    await expect(ficha.getByLabel('Dias por semana')).toHaveValue('4');
    await expect(ficha.getByText('Ficha salva.')).toHaveCount(0);
    await ficha.getByRole('button', { name: 'Salvar ficha' }).click();
    await expect(ficha.getByText('Ficha salva.')).toBeVisible();
  });
  test('administrador vê a ficha só para leitura e "sem permissão" nas marcas e nas lesões', async ({ page }) => {
    await login(page, 'admin@exemplo.test');
    await open(page, D2);
    await expect(sec(page, 'Ficha').getByLabel('Objetivo')).toBeDisabled();
    await expect(sec(page, 'Ficha').getByRole('button', { name: 'Salvar ficha' })).toHaveCount(0);
    await expect(sec(page, 'Marcas de 1RM').getByText('Sem permissão para ver esta seção.')).toBeVisible();
    await expect(sec(page, 'Lesões').getByText('Sem permissão para ver esta seção.')).toBeVisible();
  });
});

test.describe('marcas de 1RM', () => {
  test('busca com vírgula decimal, grava, confirma valor incomum e mostra o que a API confirmou', async ({ page }) => {
    await login(page, 'aluno@exemplo.test');
    await open(page, D2);
    const marcas = sec(page, 'Marcas de 1RM');
    await expect(marcas.getByText('Nenhuma marca registrada.')).toBeVisible();
    await marcas.getByLabel('Buscar exercício de força').fill('agach');
    await expect(marcas.getByRole('button', { name: 'Escolher Levantamento terra' })).toHaveCount(0);
    await marcas.getByRole('button', { name: 'Escolher Agachamento costas' }).click();
    await marcas.getByLabel('Marca em kg').fill('100,5');
    await marcas.getByLabel('Data da marca').fill(yesterday()); // a marca anterior é de outro dia; no mesmo dia o valor só corrige a marca
    await marcas.getByRole('button', { name: 'Salvar marca' }).click();
    await expect(marcas.getByText('Marca salva.')).toBeVisible();
    await expect(marcas.getByText('100,5 kg')).toBeVisible();
    await marcas.getByLabel('Buscar exercício de força').fill('agach');
    await marcas.getByRole('button', { name: 'Escolher Agachamento costas' }).click();
    await marcas.getByLabel('Marca em kg').fill('140');
    await marcas.getByRole('button', { name: 'Salvar marca' }).click();
    await expect(marcas.getByText('Este valor está fora do comum. Confirmar?')).toBeVisible();
    await expect(marcas.getByText('Novo valor: 140 kg. Marca anterior: 100,5 kg.')).toBeVisible();
    await marcas.getByRole('button', { name: 'Confirmar' }).click();
    await expect(marcas.getByText('Marca salva.')).toBeVisible();
    await expect(marcas.getByText('140 kg')).toBeVisible();
  });
  test('peso com três casas é recusado antes de enviar', async ({ page }) => {
    await login(page, 'aluno@exemplo.test');
    await open(page, D2);
    const marcas = sec(page, 'Marcas de 1RM');
    await marcas.getByLabel('Buscar exercício de força').fill('levantamento');
    await marcas.getByRole('button', { name: 'Escolher Levantamento terra' }).click();
    await marcas.getByLabel('Marca em kg').fill('80,555');
    await marcas.getByRole('button', { name: 'Salvar marca' }).click();
    await expect(marcas.getByText('Informe o peso com até duas casas decimais. Exemplo: 82,5.')).toBeVisible();
    await expect(marcas.getByText('Marca salva.')).toHaveCount(0);
  });
});

test.describe('lesões', () => {
  test('com a autorização: registra com a região obrigatória, aparece na lista e encerra', async ({ page }) => {
    await login(page, 'aluno@exemplo.test');
    await open(page, D2);
    const lesoes = sec(page, 'Lesões');
    await expect(lesoes.getByText('O treino complementa o médico e não o substitui.')).toBeVisible();
    await lesoes.getByRole('button', { name: 'Registrar lesão' }).click();
    await expect(lesoes.getByText('Escolha a região da lesão.')).toBeVisible();
    await lesoes.getByLabel(/Região/).selectOption('other');
    await expect(lesoes.getByText(/A proposta automática de semana não será usada/)).toBeVisible();
    await lesoes.getByLabel(/Região/).selectOption('knee');
    await lesoes.getByLabel(/Padrão de movimento/).selectOption('squat');
    await lesoes.getByLabel(/Nota/).fill(SENTINEL);
    await lesoes.getByRole('button', { name: 'Registrar lesão' }).click();
    await expect(lesoes.getByText('Lesão registrada.')).toBeVisible();
    await expect(lesoes.getByRole('table').getByText(SENTINEL)).toBeVisible();
    await lesoes.getByRole('button', { name: 'Encerrar a lesão: Joelho' }).click();
    await lesoes.getByRole('button', { name: 'Sim, encerrar' }).click();
    await expect(lesoes.getByText('Lesão encerrada.')).toBeVisible();
    await expect(lesoes.getByRole('button', { name: /Encerrar a lesão/ })).toHaveCount(0);
  });
  test('sem a autorização: "autorização recusada ou revogada", sem lista nem formulário, sem dizer se há lesão', async ({ page }) => {
    await login(page, 'aluno@exemplo.test');
    await open(page, D3);
    const lesoes = sec(page, 'Lesões');
    await expect(lesoes.getByText('Autorização recusada ou revogada')).toBeVisible();
    await expect(lesoes.getByText(CONSENT_TEXT)).toBeVisible();
    await expect(lesoes.getByRole('table')).toHaveCount(0);
    await expect(lesoes.getByLabel(/Região/)).toHaveCount(0);
    await expect(lesoes.getByText('Nenhuma lesão registrada.')).toHaveCount(0);
  });
  test('autorização revogada com a tela aberta: o próximo pedido recusado apaga a lista e o que foi digitado', async ({ page, request }) => {
    await control(request, 'injury', { athleteId: D2, region: 'shoulder', note: SENTINEL });
    await login(page, 'aluno@exemplo.test');
    await open(page, D2);
    const lesoes = sec(page, 'Lesões');
    await expect(lesoes.getByText(SENTINEL)).toBeVisible();
    await lesoes.getByLabel(/Região/).selectOption('hip');
    await lesoes.getByLabel(/Nota/).fill('texto digitado agora');
    await control(request, 'consent', { athleteId: D2, kind: 'health', state: 'revoked' });
    await lesoes.getByRole('button', { name: 'Registrar lesão' }).click();
    await expect(lesoes.getByText('Autorização recusada ou revogada')).toBeVisible();
    await expect(lesoes.getByText('A autorização do aluno foi revogada. Nada foi gravado e o que estava na tela foi apagado.')).toBeVisible();
    await expect(page.locator('body')).not.toContainText(SENTINEL);
    await expect(page.locator('body')).not.toContainText('texto digitado agora');
    expect(await page.evaluate(() => JSON.stringify([localStorage, sessionStorage]) + location.href)).not.toContain(SENTINEL);
    expect(await (await request.get(`${MOCK}/__test/injuries?athleteId=${D2}`)).json()).toHaveLength(1); // nada novo foi gravado
  });
  test('dois treinadores: a mesma lesão registrada ao mesmo tempo mostra o conflito e mantém o texto', async ({ page, request }) => {
    await login(page, 'aluno@exemplo.test');
    await open(page, D2);
    const lesoes = sec(page, 'Lesões');
    await lesoes.getByLabel(/Região/).selectOption('knee');
    await lesoes.getByLabel(/Nota/).fill('texto que não pode sumir');
    await control(request, 'injury', { athleteId: D2, region: 'knee' }); // o outro treinador chegou primeiro
    await lesoes.getByRole('button', { name: 'Registrar lesão' }).click();
    await expect(lesoes.getByText(/Já existe uma lesão ativa na mesma região e no mesmo padrão/)).toBeVisible();
    await expect(lesoes.getByLabel(/Nota/)).toHaveValue('texto que não pode sumir');
    await expect(lesoes.getByRole('table')).toBeVisible(); // a lista foi atualizada com a lesão do outro
  });
});

test.describe('segurança da página', () => {
  test('sem o atributo style e sem violação da CSP', async ({ page }) => {
    const errors: string[] = [];
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
    await login(page, 'aluno@exemplo.test');
    await open(page, D2);
    await expect(sec(page, 'Lesões').getByLabel(/Região/)).toBeVisible();
    expect(await page.locator('main [style]').count()).toBe(0);
    expect(errors.filter((e) => /Content Security Policy|CSP/i.test(e))).toEqual([]);
  });
});

test.describe('360 px e só com teclado', () => {
  test.use({ viewport: { width: 360, height: 740 } });
  test('as três seções cabem sem rolagem horizontal; alvos de 44 px', async ({ page, request }) => {
    await control(request, 'injury', { athleteId: D2, region: 'lower_back', note: SENTINEL });
    await login(page, 'aluno@exemplo.test');
    await open(page, D2);
    await expect(sec(page, 'Lesões').getByText(SENTINEL)).toBeVisible();
    await page.waitForLoadState('networkidle');
    expect(await overflow(page)).toBeLessThanOrEqual(0);
    for (const b of await page.getByRole('button').all()) if (await b.isVisible()) expect((await b.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    for (const loc of [sec(page, 'Ficha').getByLabel('Objetivo'), sec(page, 'Lesões').getByLabel(/Região/)]) expect((await loc.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  });
  test('preencher e salvar a ficha só com o teclado', async ({ page }) => {
    await login(page, 'aluno@exemplo.test');
    await open(page, D2);
    const ficha = sec(page, 'Ficha');
    await expect(ficha.getByLabel('Objetivo')).toBeVisible();
    const tabTo = async (loc: ReturnType<Page['locator']>) => {
      for (let i = 0; i < 60 && !(await loc.evaluate((el) => el === document.activeElement)); i += 1) await page.keyboard.press('Tab');
      await expect(loc).toBeFocused();
    };
    await tabTo(ficha.getByLabel('Objetivo'));
    await page.keyboard.type('Força');
    await page.keyboard.press('Tab');
    await page.keyboard.type('Iniciante');
    await page.keyboard.press('Tab');
    await page.keyboard.type('3');
    await page.keyboard.press('Tab');
    await page.keyboard.type('60');
    await tabTo(ficha.getByRole('checkbox', { name: 'Barra', exact: true }));
    await page.keyboard.press('Space');
    await tabTo(ficha.getByRole('button', { name: 'Salvar ficha' }));
    await page.keyboard.press('Enter');
    await expect(ficha.getByText('Ficha salva.')).toBeVisible();
    await expect(ficha.getByLabel('Objetivo')).toHaveValue('strength');
  });
});
