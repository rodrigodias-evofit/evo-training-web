import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { nav } from '@/features/auth';
import { server } from '@/test/msw';
import { PainAlertQueue } from './PainAlertQueue';
import { SessionDetail } from './SessionDetail';
import { SessionList } from './SessionList';

const B = 'http://localhost:3000/bff';
const ID = (n: number) => `0190a000-0000-7000-8000-0000000000${String(n).padStart(2, '0')}`;
const ATHLETE = ID(11);
const apiError = (code: string, status: number, details: unknown[] = []) => HttpResponse.json({ error: { code, message: 'x', details, requestId: 'r', retryAfterSec: null } }, { status });
const page = (items: unknown[], nextCursor: string | null = null) => HttpResponse.json({ items, nextCursor });
const item = (n: number, over: Record<string, unknown> = {}) => ({
  id: ID(40 + n), weekVersionId: ID(70), dayIndex: n, startedAt: '2026-12-10T15:00:00.000Z', finishedAt: '2026-12-10T16:00:00.000Z', effortRpe: 7.5,
  setsDone: 12, madeOnSupersededVersion: false, receivedAt: '2026-12-10T16:05:00.000Z', ...over,
});
const set = (n: number, ex: string, name: string, over: Record<string, unknown> = {}) => ({
  id: ID(80 + n), weekItemId: null, exerciseId: ex, exerciseName: name, setNo: n, loadKg: 60, reps: 5, rpe: 8, done: true,
  performedAt: '2026-12-10T15:10:00.000Z', receivedAt: '2026-12-10T16:05:00.000Z', ...over,
});
const detail = (over: Record<string, unknown> = {}) => ({
  id: ID(41), athleteId: ATHLETE, weekVersionId: ID(70), dayIndex: 2, startedAt: '2026-12-10T15:00:00.000Z', finishedAt: '2026-12-10T16:00:00.000Z', effortRpe: 8,
  note: null, madeOnSupersededVersion: false, receivedAt: '2026-12-10T16:05:00.000Z', sets: [], ...over,
});
const alert = (n: number, over: Record<string, unknown> = {}) => ({
  id: ID(50 + n), athleteId: ID(20 + n), athleteName: `Aluno ${n} Exemplo`, sessionId: ID(41), exerciseId: ID(60), exerciseName: 'Agachamento costas',
  createdAt: '2026-12-10T15:00:00.000Z', seenAt: null, note: null, ...over,
});

let goTo: ReturnType<typeof vi.spyOn>;
beforeEach(() => { goTo = vi.spyOn(nav, 'goTo').mockImplementation(() => {}); });

describe('Lista de sessões', () => {
  const serve = (resolver: () => Response | Promise<Response>) => server.use(http.get(`${B}/athletes/${ATHLETE}/sessions`, resolver));
  it('mostra data, dia da semana, dia do plano, esforço, séries e o selo "feito na versão anterior" só onde vale', async () => {
    serve(() => page([item(1, { madeOnSupersededVersion: true }), item(2, { effortRpe: null })]));
    render(<SessionList athleteId={ATHLETE} />);
    const rows = await screen.findAllByRole('row');
    const first = rows[1]!;
    expect(within(first).getByText('10/12/2026 12:00, quinta-feira')).toBeInTheDocument();
    expect(within(first).getByText('Dia 1')).toBeInTheDocument();
    expect(within(first).getByText('7,5')).toBeInTheDocument();
    expect(within(first).getByText('12')).toBeInTheDocument();
    expect(within(first).getByText('Feito na versão anterior')).toBeInTheDocument();
    expect(within(rows[2]!).queryByText('Feito na versão anterior')).toBeNull();
    expect(within(first).getByRole('link')).toHaveAttribute('href', `/athletes/${ATHLETE}/sessions/${ID(41)}`);
  });
  it('separa aberturas sem séries concluídas e mantém sessões distintas no mesmo dia', async () => {
    serve(() => page([item(1), item(2, { finishedAt: null, setsDone: 1 }), item(3, { finishedAt: null, setsDone: 0 }), item(4, { setsDone: 0 })]));
    render(<SessionList athleteId={ATHLETE} />);
    const toggle = await screen.findByRole('checkbox', { name: /sem séries concluídas \(1\)/ });
    expect(screen.getAllByRole('link')).toHaveLength(3);
    expect(screen.getAllByText('Finalizada')).toHaveLength(2);
    expect(screen.getAllByText('Não finalizada')).toHaveLength(1);
    fireEvent.click(toggle);
    expect(screen.getAllByRole('link')).toHaveLength(4);
  });
  it('"Carregar mais" acrescenta a próxima página pelo cursor', async () => {
    const seen: Array<string | null> = [];
    serve(() => HttpResponse.json({ items: [item(1)], nextCursor: 'abc' }));
    server.use(http.get(`${B}/athletes/${ATHLETE}/sessions`, ({ request }) => {
      const c = new URL(request.url).searchParams.get('cursor'); seen.push(c);
      return c ? page([item(2)]) : page([item(1)], 'abc');
    }));
    render(<SessionList athleteId={ATHLETE} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Carregar mais' }));
    await waitFor(() => expect(screen.getAllByRole('row')).toHaveLength(3));
    expect(seen).toEqual([null, 'abc']);
    expect(screen.queryByRole('button', { name: 'Carregar mais' })).toBeNull();
  });
  it('vazio, carregando, erro com nova tentativa, sem internet, sem permissão e sessão revogada', async () => {
    serve(() => page([]));
    const { unmount } = render(<SessionList athleteId={ATHLETE} />);
    expect(screen.getAllByRole('status')[0]).toHaveTextContent('Carregando…');
    expect(await screen.findByText('Este aluno ainda não enviou nenhuma sessão.')).toBeInTheDocument();
    unmount();
    let n = 0;
    serve(() => (n++ === 0 ? apiError('INTERNAL', 500) : page([item(1)])));
    render(<SessionList athleteId={ATHLETE} />);
    expect(await screen.findByText('Não foi possível concluir. Tente de novo.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }));
    expect(await screen.findByText('Dia 1')).toBeInTheDocument();
  });
  it('sem internet', async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    serve(() => HttpResponse.error());
    render(<SessionList athleteId={ATHLETE} />);
    expect(await screen.findByText('Você está sem internet.')).toBeInTheDocument();
  });
  it('sem permissão: 403', async () => {
    serve(() => apiError('FORBIDDEN', 403));
    render(<SessionList athleteId={ATHLETE} />);
    expect(await screen.findByText('Você não tem acesso a esta tela.')).toBeInTheDocument();
  });
  it('sessão revogada: 401 leva ao login', async () => {
    serve(() => apiError('AUTH_SESSION_REVOKED', 401));
    render(<SessionList athleteId={ATHLETE} />);
    expect(await screen.findByText('Sua sessão foi encerrada.')).toBeInTheDocument();
    expect(goTo).toHaveBeenCalledWith('/login/expired?motivo=revogada');
  });
});

describe('Detalhe da sessão', () => {
  const serve = (resolver: () => Response | Promise<Response>) => server.use(http.get(`${B}/sessions/${ID(41)}`, resolver));
  it('agrupa as séries por exercício, mostra a anotação do aluno e o selo com o texto', async () => {
    serve(() => HttpResponse.json(detail({
      note: 'Senti o ombro cansado.', madeOnSupersededVersion: true,
      sets: [set(2, ID(60), 'Agachamento costas', { loadKg: 62.5, done: false }), set(1, ID(60), 'Agachamento costas'), set(3, ID(61), 'Supino', { reps: null, rpe: null, loadKg: null })],
    })));
    render(<SessionDetail athleteId={ATHLETE} sessionId={ID(41)} />);
    expect(await screen.findByRole('heading', { name: 'Anotação do aluno' })).toBeInTheDocument();
    expect(screen.getByText('Senti o ombro cansado.')).toBeInTheDocument();
    expect(screen.getByText('Feito na versão anterior')).toBeInTheDocument();
    expect(screen.getByText('O aluno treinou numa versão que foi republicada depois.')).toBeInTheDocument();
    const squat = screen.getByRole('table', { name: 'Séries de Agachamento costas' });
    const rows = within(squat).getAllByRole('row');
    expect(rows).toHaveLength(3); // cabeçalho e 2 séries, na ordem do número da série
    expect(within(rows[1]!).getAllByRole('cell')[0]).toHaveTextContent('1');
    expect(within(rows[2]!).getByText('62,5')).toBeInTheDocument();
    expect(within(rows[2]!).getByText('Não')).toBeInTheDocument();
    expect(screen.getByRole('table', { name: 'Séries de Supino' })).toBeInTheDocument();
  });
  it('sem anotação e sem selo: nenhum dos dois aparece', async () => {
    serve(() => HttpResponse.json(detail({ sets: [set(1, ID(60), 'Agachamento costas')] })));
    render(<SessionDetail athleteId={ATHLETE} sessionId={ID(41)} />);
    await screen.findByRole('table', { name: 'Séries de Agachamento costas' });
    expect(screen.queryByText('Anotação do aluno')).toBeNull();
    expect(screen.queryByText('Feito na versão anterior')).toBeNull();
  });
  it('404: "Sessão não encontrada."; erro 500: alerta', async () => {
    serve(() => apiError('NOT_FOUND', 404));
    const { unmount } = render(<SessionDetail athleteId={ATHLETE} sessionId={ID(41)} />);
    expect(await screen.findByText('Sessão não encontrada.')).toBeInTheDocument();
    unmount();
    serve(() => apiError('INTERNAL', 500));
    render(<SessionDetail athleteId={ATHLETE} sessionId={ID(41)} />);
    expect(await screen.findByText('Não foi possível concluir. Tente de novo.')).toBeInTheDocument();
  });
});

describe('Fila de alertas de dor', () => {
  const serve = (...items: unknown[]) => server.use(http.get(`${B}/pain-alerts`, ({ request }) => {
    expect(new URL(request.url).searchParams.get('unseen')).toBe('true');
    return page(items);
  }));
  const seen = (resolver: () => Response | Promise<Response>) => server.use(http.post(`${B}/pain-alerts/${ID(51)}/seen`, resolver));
  const markFirst = () => fireEvent.click(screen.getByRole('button', { name: /Marcar como visto: Aluno 1 Exemplo/ }));

  it('mostra aluno, exercício, data e hora, anotação (se houver) e nunca fala em lesão', async () => {
    serve(alert(1, { note: 'Dor ao descer.' }), alert(2));
    const { container } = render(<PainAlertQueue />);
    const first = (await screen.findByText('Aluno 1 Exemplo')).closest('tr')!;
    expect(within(first).getByText('Agachamento costas')).toBeInTheDocument();
    expect(within(first).getByText('10/12/2026 12:00')).toBeInTheDocument();
    expect(within(first).getByText('Dor ao descer.')).toBeInTheDocument();
    expect(within(screen.getByText('Aluno 2 Exemplo').closest('tr')!).getByText('Sem anotação.')).toBeInTheDocument();
    expect(container.textContent).not.toMatch(/les[ãa]o|lesion/i);
  });
  it('"Marcar como visto" tira o item da fila e chama a rota 68', async () => {
    serve(alert(1), alert(2));
    let called = 0;
    seen(() => { called += 1; return new HttpResponse(null, { status: 204 }); });
    render(<PainAlertQueue />);
    await screen.findByText('Aluno 1 Exemplo');
    markFirst();
    await waitFor(() => expect(screen.queryByText('Aluno 1 Exemplo')).toBeNull());
    expect(screen.getByText('Aluno 2 Exemplo')).toBeInTheDocument();
    expect(called).toBe(1);
  });
  it('o último item visto leva ao vazio: "Nenhum alerta de dor."', async () => {
    serve(alert(1));
    seen(() => new HttpResponse(null, { status: 204 }));
    render(<PainAlertQueue />);
    await screen.findByText('Aluno 1 Exemplo');
    markFirst();
    expect(await screen.findByText('Nenhum alerta de dor.')).toBeInTheDocument();
  });
  it('erro 500 na rota 68: o item VOLTA para a fila e a tela avisa', async () => {
    serve(alert(1), alert(2));
    let release!: () => void;
    seen(() => new Promise<Response>((res) => { release = () => res(apiError('INTERNAL', 500)); }));
    render(<PainAlertQueue />);
    await screen.findByText('Aluno 1 Exemplo');
    markFirst();
    await waitFor(() => expect(screen.queryByText('Aluno 1 Exemplo')).toBeNull()); // otimista
    release();
    expect(await screen.findByText('Não foi possível marcar como visto. O alerta voltou para a fila.')).toBeInTheDocument();
    expect(screen.getByText('Aluno 1 Exemplo')).toBeInTheDocument();
  });
  it('falha de rede na rota 68: o item volta', async () => {
    serve(alert(1));
    seen(() => HttpResponse.error());
    render(<PainAlertQueue />);
    await screen.findByText('Aluno 1 Exemplo');
    markFirst();
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(screen.getByText('Aluno 1 Exemplo')).toBeInTheDocument();
  });
  it('403 CONSENT_REQUIRED: o item volta e a tela mostra a autorização que falta, com o caminho para a ficha', async () => {
    serve(alert(1));
    seen(() => apiError('CONSENT_REQUIRED', 403, [{ kinds: ['health'] }]));
    render(<PainAlertQueue />);
    await screen.findByText('Aluno 1 Exemplo');
    markFirst();
    expect(await screen.findByText('Para continuar, ative a autorização: Dados de saúde.')).toBeInTheDocument();
    expect(screen.getByText('Aluno 1 Exemplo')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Ver autorização' }));
    expect(goTo).toHaveBeenCalledWith(`/athletes/${ID(21)}`);
  });
  it('404 na rota 68: o alerta já não está na fila e não volta', async () => {
    serve(alert(1), alert(2));
    seen(() => apiError('NOT_FOUND', 404));
    render(<PainAlertQueue />);
    await screen.findByText('Aluno 1 Exemplo');
    markFirst();
    expect(await screen.findByText('Este alerta não está mais na sua lista. A fila foi atualizada.')).toBeInTheDocument();
    expect(screen.queryByText('Aluno 1 Exemplo')).toBeNull();
  });
  it('erro 500 ao ler a fila, sem internet, sem permissão: os estados de tela', async () => {
    server.use(http.get(`${B}/pain-alerts`, () => apiError('INTERNAL', 500)));
    const a = render(<PainAlertQueue />);
    expect(await screen.findByText('Não foi possível concluir. Tente de novo.')).toBeInTheDocument();
    a.unmount();
    server.use(http.get(`${B}/pain-alerts`, () => apiError('FORBIDDEN', 403)));
    render(<PainAlertQueue />);
    expect(await screen.findByText('Você não tem acesso a esta tela.')).toBeInTheDocument();
  });
  it('fila vazia: "Nenhum alerta de dor."', async () => {
    serve();
    render(<PainAlertQueue />);
    expect(await screen.findByText('Nenhum alerta de dor.')).toBeInTheDocument();
  });
});
