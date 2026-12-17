import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { nav } from '@/features/auth';
import { server } from '@/test/msw';

const refresh = vi.hoisted(() => vi.fn());
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh, push: vi.fn() }) }));

import { TeamInvites } from './team-invites';
import { TeamSettings } from './team-settings';
import { TeamUsers } from './team-users';

const B = 'http://localhost:3000/bff';
const apiError = (code: string, status: number) => HttpResponse.json({ error: { code, message: 'x', details: [], requestId: 'r', retryAfterSec: null } }, { status });
const ID = (n: number) => `0190a000-0000-7000-8000-0000000000${String(n).padStart(2, '0')}`;
const team = { id: ID(1), name: 'Equipe Exemplo', accentHex: null, timezone: 'America/Sao_Paulo' };
const user = (n: number, over: Record<string, unknown> = {}) => ({
  id: ID(n), name: `Pessoa ${n}`, email: `p${n}@exemplo.test`, roles: { admin: false, coach: true, athlete: false }, status: 'active', lastLoginAt: null, ...over,
});
const invite = (n: number, over: Record<string, unknown> = {}) => ({
  id: ID(n), email: `c${n}@exemplo.test`, roles: { admin: false, coach: true, athlete: false }, coachId: null, state: 'open',
  createdAt: '2026-12-17T12:00:00.000Z', expiresAt: '2026-12-20T12:00:00.000Z', usedAt: null, revokedAt: null, ...over,
});
const page = (items: unknown[], nextCursor: string | null = null) => HttpResponse.json({ items, nextCursor });

let goTo: ReturnType<typeof vi.spyOn>;
beforeEach(() => { document.documentElement.removeAttribute('style'); goTo = vi.spyOn(nav, 'goTo').mockImplementation(() => {}); refresh.mockReset(); });

// Cada tela nova passa pelos estados: carregando, vazio, erro, sem internet, sem permissão e autorização recusada ou revogada.
const screens = [
  { name: 'Dados da equipe', url: `${B}/team`, ok: () => HttpResponse.json(team), ui: <TeamSettings />, ready: () => screen.findByLabelText('Nome da equipe'), empty: null },
  { name: 'Usuários', url: `${B}/team/users`, ok: () => page([user(2)]), ui: <TeamUsers />, ready: () => screen.findByText('Pessoa 2'), empty: { body: () => page([]), text: 'Nenhum usuário encontrado com estes filtros.' } },
  { name: 'Convites', url: `${B}/team/invites`, ok: () => page([invite(3)]), ui: <TeamInvites />, ready: () => screen.findByText('c3@exemplo.test'), empty: { body: () => page([]), text: 'Nenhum convite encontrado.' } },
];

describe.each(screens)('$name: seis estados', (s) => {
  const withCoaches = () => http.get(`${B}/team/users`, () => page([user(9)])); // o formulário de convite lista treinadores
  const serve = (resolver: () => Response | Promise<Response>) => server.use(http.get(s.url, resolver), ...(s.name === 'Convites' ? [withCoaches()] : []));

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
  it('sem permissão: 403 mostra "Você não tem acesso a esta tela."', async () => {
    serve(() => apiError('FORBIDDEN', 403));
    render(s.ui);
    expect(await screen.findByText('Você não tem acesso a esta tela.')).toBeInTheDocument();
  });
  it('autorização revogada: 401 leva ao login com o motivo', async () => {
    serve(() => apiError('AUTH_SESSION_REVOKED', 401));
    render(s.ui);
    expect(await screen.findByText('Sua sessão foi encerrada.')).toBeInTheDocument();
    expect(goTo).toHaveBeenCalledWith('/login/expired?motivo=revogada');
  });
});

describe('usuários: ações e mensagens de erro', () => {
  it('desativar o último administrador mostra a mensagem do servidor e a lista não muda', async () => {
    const admin = user(5, { name: 'Admin Único', roles: { admin: true, coach: false, athlete: false } });
    server.use(http.get(`${B}/team/users`, () => page([admin])), http.patch(`${B}/team/users/${admin.id}`, () => apiError('LAST_ADMIN', 409)));
    render(<TeamUsers />);
    fireEvent.click(await screen.findByRole('button', { name: 'Desativar: Admin Único' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Admin Único: A equipe precisa de pelo menos um administrador ativo.');
    expect(screen.getByRole('button', { name: 'Desativar: Admin Único' })).toBeInTheDocument();
  });
  it('papel inválido mostra a mensagem; troca de papel usa o formato roles { admin }', async () => {
    const u = user(6);
    let sent: unknown;
    server.use(http.get(`${B}/team/users`, () => page([u])), http.patch(`${B}/team/users/${u.id}`, async ({ request }) => { sent = await request.json(); return apiError('ROLE_INVALID', 422); }));
    render(<TeamUsers />);
    fireEvent.click(await screen.findByRole('button', { name: 'Tornar administrador: Pessoa 6' }));
    expect(await screen.findByText('Pessoa 6: Esta combinação de papéis não é permitida.')).toBeInTheDocument();
    expect(sent).toEqual({ roles: { admin: true } });
  });
  it('sucesso atualiza a linha; aluno não tem botões de papel; filtros chamam a API com role e status', async () => {
    const coach = user(7);
    const athlete = user(8, { roles: { admin: false, coach: false, athlete: true } });
    const queries: string[] = [];
    server.use(
      http.get(`${B}/team/users`, ({ request }) => { queries.push(new URL(request.url).search); return page([coach, athlete]); }),
      http.patch(`${B}/team/users/${coach.id}`, () => HttpResponse.json({ ...coach, status: 'disabled' })),
    );
    render(<TeamUsers />);
    const row = (await screen.findByText('Pessoa 8')).closest('tr')!;
    expect(within(row).queryByRole('button', { name: /administrador/i })).toBeNull();
    expect(within(row).getByRole('button', { name: 'Desativar: Pessoa 8' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Desativar: Pessoa 7' }));
    expect(await screen.findByRole('button', { name: 'Ativar: Pessoa 7' })).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Papel'), { target: { value: 'coach' } });
    fireEvent.change(screen.getByLabelText('Estado'), { target: { value: 'active' } });
    await waitFor(() => expect(queries.at(-1)).toContain('role=coach'));
    await waitFor(() => expect(queries.at(-1)).toContain('status=active'));
  });
  it('"Carregar mais" acrescenta a próxima página pelo cursor', async () => {
    server.use(http.get(`${B}/team/users`, ({ request }) => (new URL(request.url).searchParams.get('cursor') === 'c2' ? page([user(11)]) : page([user(10)], 'c2'))));
    render(<TeamUsers />);
    fireEvent.click(await screen.findByRole('button', { name: 'Carregar mais' }));
    expect(await screen.findByText('Pessoa 11')).toBeInTheDocument();
    expect(screen.getByText('Pessoa 10')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Carregar mais' })).toBeNull();
  });
});

describe('equipe: cor e contraste', () => {
  it('#000000 mostra o aviso ao lado da cor e não envia nada', async () => {
    let patched = 0;
    server.use(http.get(`${B}/team`, () => HttpResponse.json(team)), http.patch(`${B}/team`, () => { patched += 1; return HttpResponse.json(team); }));
    render(<TeamSettings />);
    const color = await screen.findByLabelText('Cor em #RRGGBB');
    fireEvent.change(color, { target: { value: '#000000' } });
    const warn = screen.getByRole('alert');
    expect(warn).toHaveTextContent('Esta cor tem pouco contraste. Escolha uma mais clara.');
    expect(color).toHaveAttribute('aria-describedby', 'team-color-err');
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));
    expect(patched).toBe(0);
  });
  it('a API recusar a cor (422) mostra o mesmo aviso e não troca a cor da página', async () => {
    server.use(http.get(`${B}/team`, () => HttpResponse.json(team)), http.patch(`${B}/team`, () => apiError('THEME_LOW_CONTRAST', 422)));
    render(<TeamSettings />);
    fireEvent.change(await screen.findByLabelText('Cor em #RRGGBB'), { target: { value: '#1f6feb' } });
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));
    expect(await screen.findByText('Esta cor tem pouco contraste. Escolha uma mais clara.')).toBeInTheDocument();
    expect(document.documentElement.style.getPropertyValue('--accent')).toBe('');
    expect(screen.queryByText('Equipe salva.')).toBeNull();
  });
  it('cor válida: envia só o que mudou em maiúsculas, mostra "Equipe salva." e aplica a cor na página', async () => {
    let sent: unknown;
    server.use(http.get(`${B}/team`, () => HttpResponse.json(team)), http.patch(`${B}/team`, async ({ request }) => { sent = await request.json(); return HttpResponse.json({ ...team, accentHex: '#1F6FEB' }); }));
    render(<TeamSettings />);
    fireEvent.change(await screen.findByLabelText('Cor em #RRGGBB'), { target: { value: '#1f6feb' } });
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));
    expect(await screen.findByText('Equipe salva.')).toBeInTheDocument();
    expect(sent).toEqual({ accentHex: '#1F6FEB' });
    expect(document.documentElement.style.getPropertyValue('--accent')).toBe('#1F6FEB');
    expect(document.documentElement.style.getPropertyValue('--accent-fg')).toBe('#FFFFFF');
    expect(screen.getByRole('img', { name: 'Amostra da cor: #1F6FEB' })).toBeInTheDocument();
  });
  it('formato inválido mostra a orientação; "Voltar à cor padrão" envia null', async () => {
    let sent: unknown;
    server.use(http.get(`${B}/team`, () => HttpResponse.json({ ...team, accentHex: '#1F6FEB' })), http.patch(`${B}/team`, async ({ request }) => { sent = await request.json(); return HttpResponse.json(team); }));
    render(<TeamSettings />);
    const color = await screen.findByLabelText('Cor em #RRGGBB');
    fireEvent.change(color, { target: { value: 'azul' } });
    expect(screen.getByRole('alert')).toHaveTextContent('Use o formato #RRGGBB, por exemplo #1F6FEB.');
    fireEvent.click(screen.getByRole('button', { name: 'Voltar à cor padrão' }));
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));
    expect(await screen.findByText('Equipe salva.')).toBeInTheDocument();
    expect(sent).toEqual({ accentHex: null });
  });
  it('nome repetido (409) aparece ao lado do nome', async () => {
    server.use(http.get(`${B}/team`, () => HttpResponse.json(team)), http.patch(`${B}/team`, () => apiError('CONFLICT', 409)));
    render(<TeamSettings />);
    const name = await screen.findByLabelText('Nome da equipe');
    fireEvent.change(name, { target: { value: 'Outra Equipe' } });
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));
    expect(await screen.findByText('Já existe uma equipe com este nome.')).toBeInTheDocument();
    expect(name).toHaveAttribute('aria-invalid', 'true');
  });
});
