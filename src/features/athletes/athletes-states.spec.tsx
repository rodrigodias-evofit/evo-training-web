import { fireEvent, render, screen } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { nav } from '@/features/auth';
import { server } from '@/test/msw';
import { AthleteHeader } from './athlete-header';
import { AthleteList } from './athlete-list';

const B = 'http://localhost:3000/bff';
export const ID = (n: number) => `0190a000-0000-7000-8000-0000000000${String(n).padStart(2, '0')}`;
const apiError = (code: string, status: number) => HttpResponse.json({ error: { code, message: 'x', details: [], requestId: 'r', retryAfterSec: null } }, { status });
const athlete = (n: number, over: Record<string, unknown> = {}) => ({ id: ID(n), name: `Aluno ${n}`, email: `a${n}@exemplo.test`, status: 'active', coach: { id: ID(90), name: 'Treinador Um' }, ...over });
const summary = (n: number, over: Record<string, unknown> = {}) => ({ ...athlete(n), consents: [], ...over });

let goTo: ReturnType<typeof vi.spyOn>;
beforeEach(() => { goTo = vi.spyOn(nav, 'goTo').mockImplementation(() => {}); });

// Cada tela passa pelos seis estados: carregando, vazio, erro, sem internet, sem permissão e autorização recusada ou revogada.
const screens = [
  { name: 'Lista de alunos', url: `${B}/athletes`, ok: () => HttpResponse.json({ items: [athlete(1)], nextCursor: null }), ui: <AthleteList />, ready: () => screen.findByText('Aluno 1'),
    empty: { body: () => HttpResponse.json({ items: [], nextCursor: null }), text: 'Nenhum aluno encontrado.' } },
  { name: 'Aluno', url: `${B}/athletes/${ID(1)}`, ok: () => HttpResponse.json(summary(1)), ui: <AthleteHeader athleteId={ID(1)} isAdmin={false} />, ready: () => screen.findByRole('heading', { name: 'Aluno 1' }), empty: null },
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
  it('autorização revogada: 401 leva ao login com o motivo', async () => {
    serve(() => apiError('AUTH_SESSION_REVOKED', 401));
    render(s.ui);
    expect(await screen.findByText('Sua sessão foi encerrada.')).toBeInTheDocument();
    expect(goTo).toHaveBeenCalledWith('/login/expired?motivo=revogada');
  });
});

describe('Aluno: cabeçalho', () => {
  it('404 mostra "Aluno não encontrado" e o caminho de volta, sem mostrar dado', async () => {
    server.use(http.get(`${B}/athletes/${ID(5)}`, () => apiError('NOT_FOUND', 404)));
    render(<AthleteHeader athleteId={ID(5)} isAdmin />);
    expect(await screen.findByText('Aluno não encontrado')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Voltar para a lista' })).toHaveAttribute('href', '/athletes');
    expect(screen.queryByLabelText('Treinador do aluno')).toBeNull();
  });
  it('mostra nome, e-mail, estado e "Treinador: <nome>"; sem treinador mostra "Sem treinador"', async () => {
    server.use(http.get(`${B}/athletes/${ID(1)}`, () => HttpResponse.json(summary(1))), http.get(`${B}/athletes/${ID(2)}`, () => HttpResponse.json(summary(2, { coach: null, status: 'disabled' }))));
    const { unmount } = render(<AthleteHeader athleteId={ID(1)} isAdmin={false} />);
    expect(await screen.findByText('Treinador: Treinador Um')).toBeInTheDocument();
    expect(screen.getByText('a1@exemplo.test')).toBeInTheDocument();
    expect(screen.getByText('Estado: Ativo')).toBeInTheDocument();
    unmount();
    render(<AthleteHeader athleteId={ID(2)} isAdmin={false} />);
    expect(await screen.findByText('Treinador: Sem treinador')).toBeInTheDocument();
    expect(screen.getByText('Estado: Desativado')).toBeInTheDocument();
  });
  it('treinador (sem papel de administrador) não vê o seletor e a tela não pede a lista de treinadores', async () => {
    let asked = 0;
    server.use(http.get(`${B}/athletes/${ID(1)}`, () => HttpResponse.json(summary(1))), http.get(`${B}/team/users`, () => { asked += 1; return HttpResponse.json({ items: [], nextCursor: null }); }));
    render(<AthleteHeader athleteId={ID(1)} isAdmin={false} />);
    await screen.findByRole('heading', { name: 'Aluno 1' });
    expect(screen.queryByLabelText('Treinador do aluno')).toBeNull();
    expect(asked).toBe(0);
  });
  it('a seção de autorizações recebe o aluno e as autorizações do resumo', async () => {
    server.use(http.get(`${B}/athletes/${ID(1)}`, () => HttpResponse.json(summary(1, { consents: [{ kind: 'health', state: 'granted' }] }))));
    const Consents = ({ athleteId, consents }: { athleteId: string; consents: { kind: string; state: string }[] }) => <p>{`${athleteId}:${consents.map((c) => `${c.kind}=${c.state}`).join()}`}</p>;
    render(<AthleteHeader athleteId={ID(1)} isAdmin={false} consentsSection={Consents} />);
    expect(await screen.findByText(`${ID(1)}:health=granted`)).toBeInTheDocument();
  });
});
