import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { nav } from '@/features/auth';
import { server } from '@/test/msw';

const logout = vi.hoisted(() => vi.fn());
vi.mock('@/features/auth/logout-action', () => ({ logoutAction: logout }));

import { Devices } from './devices';

const URL_LIST = 'http://localhost:3000/bff/me/sessions';
const A = '0190a000-0000-7000-8000-0000000000b1';
const B = '0190a000-0000-7000-8000-0000000000b2';
const list = (others = true) => [
  { id: A, client: 'web', deviceLabel: 'Navegador de teste', lastUsedAt: '2026-12-17T15:30:00.000Z', current: true },
  ...(others ? [{ id: B, client: 'mobile', deviceLabel: 'Celular Exemplo', lastUsedAt: '2026-12-16T12:05:00.000Z', current: false }] : []),
];
const apiError = (code: string, status: number) => HttpResponse.json({ error: { code, message: 'x', details: [], requestId: 'r', retryAfterSec: null } }, { status });

let goTo: ReturnType<typeof vi.spyOn>;
beforeEach(() => { goTo = vi.spyOn(nav, 'goTo').mockImplementation(() => {}); logout.mockReset(); });

describe('aparelhos: seis estados e ações (critério 18)', () => {
  it('carregando, depois lista com rótulo, tipo, último uso e selo "Este aparelho"', async () => {
    server.use(http.get(URL_LIST, () => HttpResponse.json(list())));
    render(<Devices />);
    expect(screen.getByRole('status')).toHaveTextContent('Carregando…');
    expect(await screen.findByText('Navegador de teste')).toBeInTheDocument();
    expect(screen.getByText('Este aparelho')).toBeInTheDocument();
    expect(screen.getByText('Celular Exemplo')).toBeInTheDocument();
    expect(screen.getByText(/Aplicativo · Último uso: 16\/12\/2026 09:05/)).toBeInTheDocument();
    for (const b of screen.getAllByRole('button')) expect(b.className).toContain('min-h-11');
  });
  it('vazio: só o aparelho atual mostra "Nenhum outro aparelho com sessão aberta."', async () => {
    server.use(http.get(URL_LIST, () => HttpResponse.json(list(false))));
    render(<Devices />);
    await screen.findByText('Navegador de teste');
    expect(screen.getByText('Nenhum outro aparelho com sessão aberta.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Encerrar todas as outras' })).toBeNull();
  });
  it('vazio: lista sem nenhum item', async () => {
    server.use(http.get(URL_LIST, () => HttpResponse.json([])));
    render(<Devices />);
    expect(await screen.findByText('Nenhum outro aparelho com sessão aberta.')).toBeInTheDocument();
  });
  it('erro: 500 mostra alerta e "Tentar de novo" carrega a lista', async () => {
    let n = 0;
    server.use(http.get(URL_LIST, () => (n++ === 0 ? apiError('INTERNAL', 500) : HttpResponse.json(list()))));
    render(<Devices />);
    expect(await screen.findByRole('alert')).toHaveTextContent('Não foi possível concluir');
    fireEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }));
    expect(await screen.findByText('Navegador de teste')).toBeInTheDocument();
  });
  it('sem internet: falha de rede com navigator.onLine falso', async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    server.use(http.get(URL_LIST, () => HttpResponse.error()));
    render(<Devices />);
    expect(await screen.findByText('Você está sem internet.')).toBeInTheDocument();
  });
  it('sem permissão: 403', async () => {
    server.use(http.get(URL_LIST, () => apiError('FORBIDDEN', 403)));
    render(<Devices />);
    expect(await screen.findByText('Você não tem acesso a esta tela.')).toBeInTheDocument();
  });
  it('sessão revogada: 401 mostra o aviso e leva ao login com o motivo', async () => {
    server.use(http.get(URL_LIST, () => apiError('AUTH_SESSION_REVOKED', 401)));
    render(<Devices />);
    expect(await screen.findByText('Sua sessão foi encerrada.')).toBeInTheDocument();
    expect(goTo).toHaveBeenCalledWith('/login/expired?motivo=revogada');
    expect(screen.getByRole('link', { name: 'Entrar' })).toHaveAttribute('href', '/login/expired?motivo=revogada');
  });
  it('401 sem ser revogada leva ao login como sessão expirada', async () => {
    server.use(http.get(URL_LIST, () => apiError('AUTH_REQUIRED', 401)));
    render(<Devices />);
    await screen.findByText('Sua sessão foi encerrada.');
    expect(goTo).toHaveBeenCalledWith('/login/expired?motivo=expirada');
  });
  it('encerrar outro aparelho: DELETE no /bff com corpo JSON e a lista recarrega', async () => {
    let deleted = false;
    let seen: { url: string; type: string | null } | null = null;
    server.use(
      http.get(URL_LIST, () => HttpResponse.json(deleted ? list(false) : list())),
      http.delete(`${URL_LIST}/:id`, ({ request }) => { deleted = true; seen = { url: request.url, type: request.headers.get('content-type') }; return new HttpResponse(null, { status: 204 }); }),
    );
    render(<Devices />);
    fireEvent.click(await screen.findByRole('button', { name: 'Encerrar a sessão em Celular Exemplo' }));
    await waitFor(() => expect(screen.queryByText('Celular Exemplo')).toBeNull());
    expect(seen).toEqual({ url: `${URL_LIST}/${B}`, type: 'application/json' });
    expect(screen.getByText('Nenhum outro aparelho com sessão aberta.')).toBeInTheDocument();
  });
  it('encerrar todas as outras: DELETE na coleção', async () => {
    let called = false;
    server.use(
      http.get(URL_LIST, () => HttpResponse.json(called ? list(false) : list())),
      http.delete(URL_LIST, () => { called = true; return new HttpResponse(null, { status: 204 }); }),
    );
    render(<Devices />);
    fireEvent.click(await screen.findByRole('button', { name: 'Encerrar todas as outras' }));
    await waitFor(() => expect(screen.queryByText('Celular Exemplo')).toBeNull());
  });
  it('encerrar o aparelho atual é sair da conta', async () => {
    server.use(http.get(URL_LIST, () => HttpResponse.json(list())));
    render(<Devices />);
    fireEvent.click(await screen.findByRole('button', { name: 'Encerrar a sessão em Navegador de teste' }));
    expect(logout).toHaveBeenCalledOnce();
  });
  it('falha ao encerrar mostra alerta e mantém a lista', async () => {
    server.use(
      http.get(URL_LIST, () => HttpResponse.json(list())),
      http.delete(`${URL_LIST}/:id`, () => apiError('INTERNAL', 500)),
    );
    render(<Devices />);
    fireEvent.click(await screen.findByRole('button', { name: 'Encerrar a sessão em Celular Exemplo' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Não foi possível encerrar a sessão.');
    expect(screen.getByText('Celular Exemplo')).toBeInTheDocument();
  });
  it('sessão revogada durante o encerramento leva ao login', async () => {
    server.use(
      http.get(URL_LIST, () => HttpResponse.json(list())),
      http.delete(`${URL_LIST}/:id`, () => apiError('AUTH_SESSION_REVOKED', 401)),
    );
    render(<Devices />);
    fireEvent.click(await screen.findByRole('button', { name: 'Encerrar a sessão em Celular Exemplo' }));
    await waitFor(() => expect(goTo).toHaveBeenCalledWith('/login/expired?motivo=revogada'));
  });
});
