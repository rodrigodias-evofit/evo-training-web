import { fireEvent, render, screen, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { nav } from '@/features/auth';
import { server } from '@/test/msw';
import { ReviewShell } from './review-shell';
import { sessionFlag } from './session-flag';
import { apiError, B, META, item, pendingItem, validation, version, violation, VID } from './test-fixtures';
import { serve } from './test-server';

let goTo: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  sessionStorage.clear();
  sessionFlag.ending = false;
  goTo = vi.spyOn(nav, 'goTo').mockImplementation(() => {});
});
const URL_V = `${B}/week-versions/${VID}`;
const open = async () => {
  const view = render(<ReviewShell versionId={VID} />);
  await screen.findByRole('tabpanel');
  await screen.findByRole('heading', { name: /^Erros que bloqueiam a aprovação/ }); // a validação chegou
  await screen.findByText('Resumo das mudanças'); // a diferença chegou
  return view;
};

describe('treino montado em branco', () => {
  it('não busca remoções da semana passada e abre a busca no bloco da sessão escolhida', async () => {
    serve({ version: version({ source: 'manual', startedFrom: 'empty', days: [] }), validation: validation([], [], { rowsPerDay: [] }) });
    const compare = vi.fn();
    server.use(http.get(`${URL_V}/diff`, () => { compare(); return HttpResponse.error(); }));
    render(<ReviewShell versionId={VID} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Adicionar o dia 1' }));
    fireEvent.click(screen.getByRole('button', { name: 'Dividir o dia em sessões' }));
    fireEvent.change(screen.getByRole('combobox', { name: 'Sessão' }), { target: { value: '2' } });
    fireEvent.click(screen.getByRole('button', { name: 'Adicionar bloco' }));
    expect(await screen.findByRole('searchbox', { name: 'Buscar exercício' })).toHaveFocus();
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Cancelar' }));
    const block = screen.getByRole('region', { name: 'Força, Sessão 2' });
    expect(within(block).getByRole('button', { name: 'Adicionar exercício' })).toBeEnabled();
    fireEvent.click(screen.getByRole('button', { name: 'Adicionar o dia 2' }));
    expect(screen.getByRole('tab', { name: 'Dia 2' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.queryByText('Itens que saíram')).toBeNull();
    expect(screen.queryByText('Legenda das mudanças')).toBeNull();
    expect(screen.queryByText('Nenhum erro.')).toBeNull();
    expect(screen.queryByText('Nenhuma mudança da IA para decidir.')).toBeNull();
    expect(compare).not.toHaveBeenCalled();
  });

  it('reabrir o rascunho não importa itens removidos e mantém os alertas reais', async () => {
    serve({ version: version({ source: 'manual', startedFrom: 'empty' }), validation: validation([violation('R05')], [violation('W02')]) });
    render(<ReviewShell versionId={VID} />);
    expect(await screen.findByText(/Título R05/)).toBeVisible();
    expect(screen.getByText(/Título W02/)).toBeVisible();
    expect(screen.getByRole('button', { name: 'Editar Exercício 1' })).toBeVisible();
    expect(screen.queryByText('Itens que saíram')).toBeNull();
    expect(screen.queryByText('Resumo das mudanças')).toBeNull();
  });
});

describe('inclusão de exercícios em sequência', () => {
  it('mostra o equipamento ausente e volta ao treino sem duplicar o último exercício', async () => {
    const calls = serve();
    server.use(
      http.get(`${B}/catalog/meta`, () => HttpResponse.json({ ...META, equipment: [{ code: 'band', namePt: 'Elástico' }] })),
      http.get(`${B}/catalog/exercises`, () => HttpResponse.json({ items: [
        { id: 'puxada', namePt: 'Puxada com elástico', equipment: ['band'] },
      ] })),
    );
    await open();
    fireEvent.click(screen.getByRole('button', { name: 'Adicionar exercício' }));
    fireEvent.change(screen.getByLabelText('Buscar exercício'), { target: { value: 'puxa' } });
    const pick = await screen.findByRole('button', { name: 'Escolher Puxada com elástico' });
    expect(pick).toHaveAccessibleDescription(/Elástico/);
    fireEvent.click(pick);
    expect(screen.queryByText('Corrija os campos indicados.')).toBeNull();
    expect(screen.getByText(/Fora da lista de equipamentos do aluno: Elástico/)).toBeVisible();
    fireEvent.change(screen.getByLabelText('Séries'), { target: { value: '3' } });
    fireEvent.change(screen.getByLabelText('Repetições'), { target: { value: '20' } });
    fireEvent.click(screen.getByRole('button', { name: 'Aplicar e adicionar outro' }));
    fireEvent.click(screen.getByRole('button', { name: 'Voltar ao treino' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getAllByText('Puxada com elástico')).toHaveLength(1);
    expect(screen.getByText(/3 x 20/).closest('li')).toHaveFocus();
    expect(calls.puts).toHaveLength(0);
  });

  it('leva aos bloqueios da ficha e diferencia o aviso sobre a mudança do tipo de carga', async () => {
    const v = version();
    serve({ version: v, validation: validation(
      [violation('R05', { detail: { missing: 'rings' } })],
      [violation('W01', { detail: { reason: 'kind_changed' } })],
    ) });
    server.use(http.get(`${B}/catalog/meta`, () => HttpResponse.json({ ...META, equipment: [{ code: 'rings', namePt: 'Argolas' }] })));
    await open();
    expect(await screen.findByText(/Fora da lista de equipamentos do aluno: Argolas/)).toBeVisible();
    expect(screen.getByText(/O tipo de carga mudou/)).toBeVisible();
    expect(screen.getByRole('link', { name: 'Ver 1 erro' })).toHaveAttribute('href', '#violations-title');
    expect(screen.getByRole('link', { name: 'Ver 1 aviso' })).toHaveAttribute('href', '#warnings-title');
    expect(screen.getByRole('link', { name: 'Conferir equipamentos na ficha' })).toHaveAttribute('href', `/athletes/${v.athleteId}/profile`);
    expect(screen.getByRole('button', { name: 'Ir para a aprovação' })).toHaveAttribute('aria-disabled', 'true');
  });
});

describe('revisão da semana: seis estados', () => {
  it('carregando mostra "Carregando…" e depois a semana', async () => {
    serve();
    render(<ReviewShell versionId={VID} />);
    expect(screen.getAllByRole('status')[0]).toHaveTextContent('Carregando…');
    expect(await screen.findByRole('heading', { name: 'Revisão da semana' })).toBeInTheDocument();
  });
  it('vazio: versão que não existe mostra "Semana não encontrada"', async () => {
    serve();
    server.use(http.get(URL_V, () => apiError('NOT_FOUND', 404)));
    render(<ReviewShell versionId={VID} />);
    expect(await screen.findByText('Semana não encontrada')).toBeInTheDocument();
  });
  it('erro: 500 mostra o alerta e "Tentar de novo" carrega a tela', async () => {
    serve();
    let n = 0;
    server.use(http.get(URL_V, () => (n++ === 0 ? apiError('INTERNAL', 500) : HttpResponse.json(version()))));
    render(<ReviewShell versionId={VID} />);
    expect(await screen.findByText('Não foi possível concluir. Tente de novo.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }));
    expect(await screen.findByRole('heading', { name: 'Revisão da semana' })).toBeInTheDocument();
  });
  it('sem internet: mostra "Você está sem internet."', async () => {
    serve();
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    server.use(http.get(URL_V, () => HttpResponse.error()));
    render(<ReviewShell versionId={VID} />);
    expect(await screen.findByText('Você está sem internet.')).toBeInTheDocument();
  });
  it('sem permissão: 403 mostra "Você não tem acesso a esta tela."', async () => {
    serve();
    server.use(http.get(URL_V, () => apiError('FORBIDDEN', 403)));
    render(<ReviewShell versionId={VID} />);
    expect(await screen.findByText('Você não tem acesso a esta tela.')).toBeInTheDocument();
  });
  it('sessão encerrada: 401 leva ao login com o motivo', async () => {
    serve();
    server.use(http.get(URL_V, () => apiError('AUTH_SESSION_REVOKED', 401)));
    render(<ReviewShell versionId={VID} />);
    expect(await screen.findByText('Sua sessão foi encerrada.')).toBeInTheDocument();
    expect(goTo).toHaveBeenCalledWith('/login/expired?motivo=revogada');
  });
});

describe('revisão da semana: leitura', () => {
  it('abas de dia no padrão acessível: setas trocam de aba e só a ativa entra na ordem do Tab', async () => {
    serve();
    await open();
    const tabs = screen.getAllByRole('tab');
    expect(tabs.map((t) => t.getAttribute('aria-selected'))).toEqual(['true', 'false']);
    expect(tabs.map((t) => t.tabIndex)).toEqual([0, -1]);
    expect(screen.getByRole('tabpanel')).toHaveAttribute('aria-labelledby', tabs[0]!.id);
    fireEvent.keyDown(tabs[0]!, { key: 'ArrowRight' });
    expect(tabs[1]).toHaveAttribute('aria-selected', 'true');
    expect(await screen.findByRole('heading', { name: /^Dia 2/ })).toBeInTheDocument();
    fireEvent.keyDown(tabs[1]!, { key: 'Home' });
    expect(tabs[0]).toHaveAttribute('aria-selected', 'true');
    fireEvent.keyDown(tabs[0]!, { key: 'End' });
    expect(tabs[1]).toHaveAttribute('aria-selected', 'true');
  });
  it('cada aba mostra "N de 13 linhas"; página cheia leva texto, não só cor', async () => {
    serve();
    await open();
    const tabs = screen.getAllByRole('tab');
    expect(tabs[0]).toHaveTextContent('2 de 13 linhas');
    expect(tabs[1]).toHaveTextContent('13 de 13 linhas');
    expect(tabs[1]).toHaveTextContent('página cheia');
  });
  it('selos de categoria com texto e símbolo, filtro por categoria e itens que saíram', async () => {
    serve();
    await open();
    expect(within(await screen.findByRole('tabpanel')).getByText('Subiu')).toBeInTheDocument();
    expect(screen.getByText('Saiu: Exercício Antigo')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Adicionado \(1\)/ }));
    expect(screen.getByText('Exercício 2')).toBeInTheDocument();
    expect(screen.queryByText('Exercício 1')).toBeNull();
    expect(screen.queryByText('Saiu: Exercício Antigo')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Todas' }));
    expect(screen.getByText('Exercício 1')).toBeInTheDocument();
  });
  it('versão publicada é só leitura: sem Editar, sem barra de salvar, com o aviso', async () => {
    serve({ version: version({ state: 'published' }) });
    await open();
    expect(screen.getByText(/Esta semana está publicada/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Editar / })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Salvar semana' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Adicionar exercício' })).toBeNull();
  });
  it('não usa o atributo style (a CSP o bloqueia)', async () => {
    serve({ validation: validation([violation('R07', { suggestion: 'Corte um acessório ou divida o dia em Parte 1 e Parte 2.' })]) });
    const { container } = await open();
    expect(container.querySelectorAll('[style]')).toHaveLength(0);
  });
});

describe('revisão da semana: validação e aprovação', () => {
  it('chama a validação uma vez ao abrir e nunca a cada tecla do editor', async () => {
    const calls = serve();
    await open();
    fireEvent.click(screen.getByRole('button', { name: 'Editar Exercício 1' }));
    const sets = screen.getByLabelText('Séries');
    for (const v of ['4', '45', '4', '5']) fireEvent.change(sets, { target: { value: v } });
    expect(calls.validate).toBe(1);
  });
  it('"Ir ao item" abre o editor com o foco no campo certo (R08: tipo de carga) e, para R12, foca "Confirmar"', async () => {
    serve({ version: version({}, [pendingItem(1), item(2)]), validation: validation([violation('R08', { itemId: item(2).id, exerciseName: 'Exercício 2' }), violation('R12', { itemId: pendingItem(1).id })]) });
    await open();
    fireEvent.click(screen.getByRole('button', { name: 'Ir ao item: R08, Exercício 2' }));
    expect(await screen.findByRole('dialog')).toBeInTheDocument();
    expect(screen.getByLabelText('Tipo de carga')).toHaveFocus();
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
    fireEvent.click(screen.getByRole('button', { name: 'Ir ao item: R12, Exercício 1' }));
    expect(screen.getByRole('button', { name: 'Confirmar a mudança de Exercício 1' })).toHaveFocus();
  });
  it('o link da aprovação só abre com a validação limpa e sem mudança pendente', async () => {
    serve();
    await open();
    expect(screen.getByRole('link', { name: 'Ir para a aprovação' })).toHaveAttribute('href', `/weeks/${VID}/approve`);
  });
  it.each([
    ['com erro', { validation: validation([violation('R06')]) }, 'Corrija os erros antes de aprovar.'],
    ['com mudança pendente', { version: version({}, [pendingItem(1)]), validation: validation([], [], { pendingChangeCount: 1 }) }, 'Decida as mudanças da IA antes de aprovar.'],
  ])('o link da aprovação fica desligado %s e diz por quê', async (_n, o, why) => {
    serve(o);
    await open();
    expect(screen.queryByRole('link', { name: 'Ir para a aprovação' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Ir para a aprovação' })).toHaveAttribute('aria-disabled', 'true');
    expect(screen.getByText(why)).toBeInTheDocument();
  });
  it('o link da aprovação fica desligado com alteração não salva', async () => {
    serve();
    await open();
    fireEvent.click(screen.getByRole('button', { name: 'Editar Exercício 1' }));
    fireEvent.change(screen.getByLabelText('Séries'), { target: { value: '4' } });
    fireEvent.click(screen.getByRole('button', { name: 'Aplicar ao rascunho' }));
    expect(screen.queryByRole('link', { name: 'Ir para a aprovação' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Ir para a aprovação' })).toHaveAttribute('aria-describedby', 'approve-why');
    expect(screen.getByText('Salve a semana antes de aprovar.')).toHaveAttribute('id', 'approve-why');
  });
});
