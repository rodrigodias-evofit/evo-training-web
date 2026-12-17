import { fireEvent, render, screen } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { nav } from '@/features/auth';
import { server } from '@/test/msw';
import { NewWeekForm } from './NewWeekForm';
import { WeekList } from './WeekList';
import { WeekVersionScreen } from './WeekVersionScreen';
import { apiError, ATHLETE, B, done, options, VERSION } from './test-fixtures';

let goTo: ReturnType<typeof vi.spyOn>;
beforeEach(() => { goTo = vi.spyOn(nav, 'goTo').mockImplementation(() => {}); });
const Review = () => <p>Revisão</p>;
const listItem = (n: number, over: Record<string, unknown> = {}) => ({
  weekId: `0190a000-0000-7000-8000-0000000b100${n}`, startDate: `2026-12-0${n}`, versionId: `0190a000-0000-7000-8000-0000000b000${n}`, versionNo: 1, state: 'published', intent: 'progredir',
  publishedAt: '2026-12-01T12:00:00.000Z', hasOpenDraft: false, openVersionId: null, openState: null, ...over,
});

// Cada tela passa pelos seis estados: carregando, vazio, erro, sem internet, sem permissão e autorização recusada ou revogada.
const screens = [
  { name: 'Nova semana', url: `${B}/athletes/${ATHLETE}/weeks/intent-options`, ok: () => HttpResponse.json(options()), ui: <NewWeekForm athleteId={ATHLETE} />,
    ready: () => screen.findByLabelText('Data de início'), empty: { body: () => apiError('NOT_FOUND', 404), text: 'Aluno não encontrado' } },
  { name: 'Semana', url: `${B}/week-versions/${VERSION}`, ok: () => HttpResponse.json(done()), ui: <WeekVersionScreen versionId={VERSION} isCoach review={Review} />,
    ready: () => screen.findByText('Proposta pronta'), empty: { body: () => apiError('NOT_FOUND', 404), text: 'Semana não encontrada' } },
  { name: 'Lista de semanas', url: `${B}/athletes/${ATHLETE}/weeks`, ok: () => HttpResponse.json({ items: [listItem(1)], nextCursor: null }), ui: <WeekList athleteId={ATHLETE} />,
    ready: () => screen.findByRole('link', { name: 'Semana de 01/12/2026' }), empty: { body: () => HttpResponse.json({ items: [], nextCursor: null }), text: 'Este aluno ainda não tem semanas.' } },
];

describe.each(screens)('$name: seis estados', (s) => {
  const serve = (resolver: () => Response | Promise<Response>) => server.use(http.get(s.url, resolver));
  it('carregando: mostra "Carregando…" e depois o conteúdo', async () => {
    serve(s.ok);
    render(s.ui);
    expect(screen.getAllByRole('status')[0]).toHaveTextContent('Carregando…');
    expect(await s.ready()).toBeInTheDocument();
  });
  it('vazio: mostra a mensagem de vazio', async () => {
    serve(s.empty.body);
    render(s.ui);
    expect(await screen.findByText(s.empty.text)).toBeInTheDocument();
  });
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
  it('autorização revogada: 401 leva ao login com o motivo', async () => {
    serve(() => apiError('AUTH_SESSION_REVOKED', 401));
    render(s.ui);
    expect(await screen.findByText('Sua sessão foi encerrada.')).toBeInTheDocument();
    expect(goTo).toHaveBeenCalledWith('/login/expired?motivo=revogada');
  });
});

describe('semana: papel', () => {
  it('quem não é treinador não vê a semana nem as ações', async () => {
    server.use(http.get(`${B}/week-versions/${VERSION}`, () => HttpResponse.json(done())));
    render(<WeekVersionScreen versionId={VERSION} isCoach={false} review={Review} />);
    expect(await screen.findByText('Você não tem acesso a esta tela.')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Ir para a aprovação' })).not.toBeInTheDocument();
  });
  it('a visão do aluno nunca mostra a revisão', async () => {
    server.use(http.get(`${B}/week-versions/${VERSION}`, () => HttpResponse.json({ view: 'athlete', versionId: VERSION })));
    render(<WeekVersionScreen versionId={VERSION} isCoach review={Review} />);
    expect(await screen.findByText('Você não tem acesso a esta tela.')).toBeInTheDocument();
    expect(screen.queryByText('Revisão')).not.toBeInTheDocument();
  });
});

describe('lista de semanas', () => {
  it('mostra a versão em edição de uma semana já publicada e carrega mais', async () => {
    let second = false;
    server.use(http.get(`${B}/athletes/${ATHLETE}/weeks`, ({ request }) => {
      if (new URL(request.url).searchParams.get('cursor')) { second = true; return HttpResponse.json({ items: [listItem(2)], nextCursor: null }); }
      return HttpResponse.json({ items: [listItem(1, { hasOpenDraft: true, openVersionId: '0190a000-0000-7000-8000-0000000b0099', openState: 'draft' })], nextCursor: 'abc' });
    }));
    render(<WeekList athleteId={ATHLETE} />);
    expect(await screen.findByRole('link', { name: 'Versão em edição (Rascunho)' })).toHaveAttribute('href', '/weeks/0190a000-0000-7000-8000-0000000b0099');
    expect(screen.getByRole('link', { name: 'Nova semana' })).toHaveAttribute('href', `/athletes/${ATHLETE}/new-week`);
    fireEvent.click(screen.getByRole('button', { name: 'Carregar mais' }));
    expect(await screen.findByRole('link', { name: 'Semana de 02/12/2026' })).toBeInTheDocument();
    expect(second).toBe(true);
    expect(screen.queryByRole('button', { name: 'Carregar mais' })).not.toBeInTheDocument();
  });
});
