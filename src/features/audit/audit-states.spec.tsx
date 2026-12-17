import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { nav } from '@/features/auth';
import { server } from '@/test/msw';
import { AuditLog } from './audit-log';
import { NO_FILTERS } from './filters';

const B = 'http://localhost:3000/bff';
const ID = (n: number) => `0190a000-0000-7000-8000-0000000000${String(n).padStart(2, '0')}`;
const apiError = (code: string, status: number) => HttpResponse.json({ error: { code, message: 'x', details: [], requestId: 'r', retryAfterSec: null } }, { status });
const page = (items: unknown[], nextCursor: string | null = null) => HttpResponse.json({ items, nextCursor });
const user = (n: number, name: string) => ({ id: ID(n), name, email: `p${n}@exemplo.test`, roles: { admin: false, coach: true, athlete: false }, status: 'active', lastLoginAt: null });
const people = [user(11, 'Treinador Um'), user(12, 'Treinador Dois'), user(13, 'Administrador Exemplo')];
const entry = (n: number, over: Record<string, unknown> = {}) => ({
  id: ID(40 + n), occurredAt: '2026-12-10T15:00:00.000Z', action: 'link.change', actorUserId: ID(13), actorName: 'Administrador Exemplo',
  objectType: 'athlete_link', objectId: ID(90), subjectUserId: ID(70), subjectName: 'Aluno Exemplo', meta: { fromCoachId: ID(11), toCoachId: ID(12) }, ...over,
});
const usersOk = () => http.get(`${B}/team/users`, () => page(people));

let goTo: ReturnType<typeof vi.spyOn>;
beforeEach(() => { goTo = vi.spyOn(nav, 'goTo').mockImplementation(() => {}); window.history.replaceState(null, '', '/audit'); });

describe('Auditoria: seis estados', () => {
  const serve = (resolver: () => Response | Promise<Response>) => server.use(http.get(`${B}/team/audit`, resolver), usersOk());
  it('carregando e depois o registro com data local, ação traduzida, quem, sobre quem e detalhe', async () => {
    serve(() => page([entry(1)]));
    render(<AuditLog initial={NO_FILTERS} />);
    expect(screen.getAllByRole('status')[0]).toHaveTextContent('Carregando…');
    const row = (await screen.findByText('Trocou o treinador', { selector: 'span' })).closest('tr')!;
    expect(within(row).getByText('10/12/2026 12:00')).toBeInTheDocument(); // 15:00 UTC em Brasília
    expect(within(row).getByText('Administrador Exemplo')).toBeInTheDocument();
    expect(within(row).getByText('Aluno Exemplo')).toBeInTheDocument();
    await waitFor(() => expect(within(row).getByText('de Treinador Um para Treinador Dois')).toBeInTheDocument());
  });
  it('vazio: "Nenhum registro neste período."', async () => {
    serve(() => page([]));
    render(<AuditLog initial={NO_FILTERS} />);
    expect(await screen.findByText('Nenhum registro neste período.')).toBeInTheDocument();
  });
  it('erro: 500 mostra o alerta e "Tentar de novo" carrega a tela', async () => {
    let n = 0;
    serve(() => (n++ === 0 ? apiError('INTERNAL', 500) : page([entry(1)])));
    render(<AuditLog initial={NO_FILTERS} />);
    expect(await screen.findByText('Não foi possível concluir. Tente de novo.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }));
    expect(await screen.findByText('Trocou o treinador', { selector: 'span' })).toBeInTheDocument();
  });
  it('sem internet', async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    serve(() => HttpResponse.error());
    render(<AuditLog initial={NO_FILTERS} />);
    expect(await screen.findByText('Você está sem internet.')).toBeInTheDocument();
  });
  it('sem permissão: 403 mostra "Você não tem acesso a esta tela."', async () => {
    serve(() => apiError('FORBIDDEN', 403));
    render(<AuditLog initial={NO_FILTERS} />);
    expect(await screen.findByText('Você não tem acesso a esta tela.')).toBeInTheDocument();
  });
  it('sessão revogada: 401 leva ao login com o motivo', async () => {
    serve(() => apiError('AUTH_SESSION_REVOKED', 401));
    render(<AuditLog initial={NO_FILTERS} />);
    expect(await screen.findByText('Sua sessão foi encerrada.')).toBeInTheDocument();
    expect(goTo).toHaveBeenCalledWith('/login/expired?motivo=revogada');
  });
});

describe('Auditoria: conteúdo', () => {
  it('ação sem rótulo mostra o código; o meta cru nunca aparece; sem autor vira "Sistema"', async () => {
    server.use(usersOk(), http.get(`${B}/team/audit`, () => page([
      entry(1, { action: 'acao.nova', actorUserId: null, actorName: null, subjectUserId: null, subjectName: null, meta: { email: 'pessoa@exemplo.test', segredo: 'xyz' } }),
      entry(2, { action: 'auth.login', meta: { client: 'web', sessionId: ID(99), email: 'pessoa@exemplo.test' } }),
    ])));
    const { container } = render(<AuditLog initial={NO_FILTERS} />);
    const row = (await screen.findByText('acao.nova')).closest('tr')!;
    expect(within(row).getByText('Sistema')).toBeInTheDocument();
    expect(await screen.findByText('Aparelho: navegador')).toBeInTheDocument();
    expect(container.textContent).not.toMatch(/pessoa@exemplo|xyz|sessionId|\{/);
  });
  it('nome do treinador que não está na lista de usuários aparece como "Usuário removido"', async () => {
    server.use(usersOk(), http.get(`${B}/team/audit`, () => page([entry(1, { meta: { fromCoachId: null, toCoachId: ID(77) } })])));
    render(<AuditLog initial={NO_FILTERS} />);
    expect(await screen.findByText('de Sem treinador para Usuário removido')).toBeInTheDocument();
  });
  it('"Carregar mais" acrescenta a próxima página pelo cursor', async () => {
    server.use(usersOk(), http.get(`${B}/team/audit`, ({ request }) => (new URL(request.url).searchParams.get('cursor') === 'c2' ? page([entry(2, { action: 'auth.logout', meta: {} })]) : page([entry(1)], 'c2'))));
    render(<AuditLog initial={NO_FILTERS} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Carregar mais' }));
    expect(await screen.findByText('Saiu', { selector: 'span' })).toBeInTheDocument();
    expect(screen.getByText('Trocou o treinador', { selector: 'span' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Carregar mais' })).toBeNull();
  });
});

describe('Auditoria: filtros', () => {
  const capture = () => {
    const seen: URLSearchParams[] = [];
    server.use(usersOk(), http.get(`${B}/team/audit`, ({ request }) => { seen.push(new URL(request.url).searchParams); return page([entry(1)], seen.length === 1 ? 'c2' : null); }));
    return seen;
  };
  it('ação, pessoa e período chegam à API; o último dia entra (fim exclusivo, Brasília) e o endereço guarda os filtros', async () => {
    const seen = capture();
    render(<AuditLog initial={NO_FILTERS} />);
    await screen.findByText('Trocou o treinador', { selector: 'span' });
    await screen.findByRole('option', { name: 'Treinador Um' });
    fireEvent.change(screen.getByLabelText('Ação'), { target: { value: 'link.change' } });
    fireEvent.change(screen.getByLabelText('Pessoa'), { target: { value: ID(13) } });
    fireEvent.change(screen.getByLabelText('De'), { target: { value: '2026-12-10' } });
    fireEvent.change(screen.getByLabelText('Até'), { target: { value: '2026-12-10' } });
    await waitFor(() => expect(seen.some((p) => p.get('to') === '2026-12-11T00:00:00-03:00')).toBe(true));
    const last = seen.find((p) => p.has('to'))!;
    expect(last.get('action')).toBe('link.change');
    expect(last.get('actorId')).toBe(ID(13));
    expect(last.get('from')).toBe('2026-12-10T00:00:00-03:00');
    expect(last.has('cursor')).toBe(false);
    expect(window.location.search).toBe(`?action=link.change&actor=${ID(13)}&from=2026-12-10&to=2026-12-10`);
  });
  it('trocar o filtro reinicia a paginação (a próxima página não leva o cursor antigo)', async () => {
    const seen = capture();
    render(<AuditLog initial={NO_FILTERS} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Carregar mais' }));
    await waitFor(() => expect(seen.some((p) => p.get('cursor') === 'c2')).toBe(true));
    fireEvent.change(screen.getByLabelText('Ação'), { target: { value: 'auth.login' } });
    await waitFor(() => expect(seen.some((p) => p.get('action') === 'auth.login')).toBe(true));
    expect(seen.find((p) => p.get('action') === 'auth.login')!.has('cursor')).toBe(false);
  });
  it('os filtros do endereço valem na abertura', async () => {
    const seen = capture();
    render(<AuditLog initial={{ action: 'link.change', actor: '', from: '2026-12-01', to: '' }} />);
    await screen.findByText('Trocou o treinador', { selector: 'span' });
    expect(seen[0]!.get('action')).toBe('link.change');
    expect(seen[0]!.get('from')).toBe('2026-12-01T00:00:00-03:00');
    expect(seen[0]!.has('to')).toBe(false);
    expect(screen.getByLabelText('Ação')).toHaveValue('link.change');
  });
  it('início depois do fim: mostra o aviso e não consulta', async () => {
    const seen = capture();
    render(<AuditLog initial={{ action: '', actor: '', from: '2026-12-11', to: '2026-12-10' }} />);
    expect(await screen.findByRole('alert')).toHaveTextContent('A data inicial não pode ser depois da data final.');
    expect(seen).toHaveLength(0);
  });
  it('período maior que 366 dias: mostra o aviso e não consulta', async () => {
    const seen = capture();
    render(<AuditLog initial={{ action: '', actor: '', from: '2026-01-01', to: '2027-01-02' }} />);
    expect(await screen.findByRole('alert')).toHaveTextContent('O período pode ter no máximo 366 dias.');
    expect(seen).toHaveLength(0);
  });
});
