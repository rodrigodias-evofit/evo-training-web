import { fireEvent, render, screen } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { nav } from '@/features/auth';
import { server } from '@/test/msw';
import { BoardView } from './board-view';
import { CohortDetail } from './cohort-detail';
import { CohortList } from './cohort-list';
import { apiError, B, cohort, COHORT_ID, META, page, wod, WOD_ID } from './test-fixtures';
import { WodList } from './wod-list';
import { NewWod, WodScreen } from './wod-screen';

let goTo: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  goTo = vi.spyOn(nav, 'goTo').mockImplementation(() => {});
  server.use(http.get(`${B}/catalog/meta`, () => HttpResponse.json({ ...META, methodVersion: 'm', patterns: [], conversions: {}, intents: [] })));
});

const item = { id: WOD_ID(1), title: 'Treino de teste', format: 'for_time', modality: 'solo', state: 'draft', cohortId: null, cohortName: null, publishedAt: null, updatedAt: '2026-12-16T12:00:00.000Z' };
const board = { wodId: WOD_ID(1), groups: [{ scale: 'rx', resultKind: 'time', entries: [{ position: 1, athleteId: COHORT_ID(7), athleteName: 'Aluno Exemplo', isMe: false, timeMs: 60000, rounds: null, extraReps: null, loadKg: null, performedAt: '2026-12-15T13:00:00.000Z' }] }] };

// Cada tela passa pelos seis estados: carregando, vazio, erro, sem internet, sem permissão e sessão encerrada.
const screens = [
  { name: 'Lista de turmas', url: `${B}/cohorts`, ok: () => page([cohort(1)]), ui: <CohortList canEdit />, ready: () => screen.findByRole('link', { name: 'Turma 1' }), empty: { body: () => page([]), text: 'Nenhuma turma encontrada.' } },
  { name: 'Turma', url: `${B}/cohorts`, ok: () => page([cohort(1)]), ui: <CohortDetail id={COHORT_ID(1)} canEdit />, ready: () => screen.findByRole('heading', { name: 'Turma 1' }), empty: { body: () => page([]), text: 'Turma não encontrada' } },
  { name: 'Lista de WOD', url: `${B}/wods`, ok: () => page([item]), ui: <WodList />, ready: () => screen.findByRole('link', { name: 'Treino de teste' }), empty: { body: () => page([]), text: 'Nenhum WOD encontrado.' } },
  { name: 'WOD', url: `${B}/wods/${WOD_ID(1)}`, ok: () => HttpResponse.json({ wod: wod(), conversions: [] }), ui: <WodScreen id={WOD_ID(1)} />, ready: () => screen.findByRole('heading', { name: 'Treino de teste' }), empty: { body: () => apiError('NOT_FOUND', 404), text: 'WOD não encontrado' } },
  { name: 'Quadro', url: `${B}/wods/${WOD_ID(1)}/board`, ok: () => HttpResponse.json(board), ui: <BoardView wodId={WOD_ID(1)} />, ready: () => screen.findByRole('table', { name: 'Rx: Tempo' }), empty: { body: () => HttpResponse.json({ wodId: WOD_ID(1), groups: [] }), text: 'Ninguém registrou resultado neste WOD ainda.' } },
  { name: 'Novo WOD', url: `${B}/catalog/meta`, ok: () => HttpResponse.json({ ...META, methodVersion: 'm', patterns: [], conversions: {}, intents: [] }), ui: <NewWod />, ready: () => screen.findByLabelText('Título'), empty: null },
];

describe.each(screens)('$name: seis estados', (s) => {
  const serve = (resolver: () => Response | Promise<Response>) => server.use(http.get(s.url, resolver));
  it('carregando: mostra "Carregando…" e depois o conteúdo', async () => {
    serve(s.ok);
    render(s.ui);
    expect(screen.getAllByRole('status')[0]).toHaveTextContent('Carregando…');
    expect(await s.ready()).toBeInTheDocument();
  });
  if (s.empty) {
    const e = s.empty;
    it('vazio: mostra a mensagem de vazio', async () => {
      serve(e.body);
      render(s.ui);
      expect(await screen.findByText(e.text)).toBeInTheDocument();
    });
  }
  it('erro: 500 mostra o alerta e "Tentar de novo" carrega a tela', async () => {
    let n = 0;
    serve(() => (n++ === 0 ? apiError('INTERNAL', 500) : s.ok()));
    render(s.ui);
    expect(await screen.findByText('Não foi possível concluir. Tente de novo.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }));
    expect(await s.ready()).toBeInTheDocument();
  });
  it('sem internet: mostra "Você está sem internet."', async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    serve(() => HttpResponse.error());
    render(s.ui);
    expect(await screen.findByText('Você está sem internet.')).toBeInTheDocument();
  });
  it('sem permissão: 403 mostra "Você não tem acesso a esta tela." e a orientação', async () => {
    serve(() => apiError('FORBIDDEN', 403));
    render(s.ui);
    expect(await screen.findByText('Você não tem acesso a esta tela.')).toBeInTheDocument();
    expect(screen.getByText('Fale com o administrador da equipe.')).toBeInTheDocument();
  });
  it('sessão encerrada: 401 leva ao login e a tela avisa', async () => {
    serve(() => apiError('AUTH_SESSION_REVOKED', 401));
    render(s.ui);
    expect(await screen.findByText('Sua sessão foi encerrada.')).toBeInTheDocument();
    expect(goTo).toHaveBeenCalledWith('/login/expired?motivo=revogada');
    expect(screen.getByRole('link', { name: 'Entrar' })).toBeInTheDocument();
  });
});

describe('endereço malformado', () => {
  it('id que não é UUID mostra "não encontrado" sem chamar a API', () => {
    render(<WodScreen id="x" />);
    expect(screen.getByText('WOD não encontrado')).toBeInTheDocument();
    render(<CohortDetail id="x" canEdit />);
    expect(screen.getByText('Turma não encontrada')).toBeInTheDocument();
  });
});
