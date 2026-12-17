import { render, screen } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { server } from '@/test/msw';

const jar = vi.hoisted(() => ({ get: vi.fn(() => ({ value: 'tok' })), set: vi.fn(), delete: vi.fn() }));
const hdrs = vi.hoisted(() => ({ path: '/athletes' }));
vi.mock('next/headers', () => ({ cookies: async () => jar, headers: async () => new Headers({ 'x-evo-path': hdrs.path }) }));
vi.mock('next/navigation', () => ({
  redirect: (to: string) => { throw new Error(`REDIRECT:${to}`); },
  useRouter: () => ({ refresh: vi.fn() }),
}));

import AppLayout from './layout';

const API = 'http://api.test';
const roles = (r: Partial<Record<'admin' | 'coach' | 'athlete', boolean>>) => ({ admin: false, coach: false, athlete: false, ...r });
const me = (r: ReturnType<typeof roles>, pending: unknown[] = []) =>
  HttpResponse.json({ user: { id: '0190a000-0000-7000-8000-0000000000a1', name: 'A', email: 'a@exemplo.test', roles: r }, roles: r, team: { name: 'Equipe Exemplo', accentHex: null }, termsPending: pending });
const err = (code: string, status: number) => HttpResponse.json({ error: { code, message: 'x', details: [], requestId: 'r', retryAfterSec: null } }, { status });
const show = async () => render(await AppLayout({ children: <p>conteúdo</p> }));

beforeEach(() => { vi.stubEnv('API_BASE_URL', API); hdrs.path = '/athletes'; });

describe('layout (app)', () => {
  it('treinador vê Atletas e Segurança; aluno só Segurança; tem botão Sair', async () => {
    server.use(http.get(`${API}/v1/me`, () => me(roles({ coach: true }))));
    const a = await show();
    expect(screen.getAllByRole('link').map((l) => l.textContent)).toEqual(['Atletas', 'Segurança']);
    expect(screen.getByRole('link', { name: 'Atletas' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('button', { name: 'Sair' })).toBeInTheDocument();
    a.unmount();
    server.use(http.get(`${API}/v1/me`, () => me(roles({ athlete: true }))));
    await show();
    expect(screen.getAllByRole('link').map((l) => l.textContent)).toEqual(['Segurança']);
  });
  it('termo pendente fora de /privacy/terms redireciona para os termos', async () => {
    server.use(http.get(`${API}/v1/me`, () => me(roles({ coach: true }), [{ docKind: 'terms', version: 1 }])));
    for (const p of ['/athletes', '/privacy/security', '']) {
      hdrs.path = p;
      await expect(AppLayout({ children: <p>x</p> })).rejects.toThrow('REDIRECT:/privacy/terms');
    }
  });
  it('em /privacy/terms com termo pendente mostra a tela, sem menu', async () => {
    hdrs.path = '/privacy/terms';
    server.use(http.get(`${API}/v1/me`, () => me(roles({ coach: true }), [{ docKind: 'terms', version: 1 }])));
    await show();
    expect(screen.getByText('conteúdo')).toBeInTheDocument();
    expect(screen.queryAllByRole('link')).toHaveLength(0);
  });
  it('401 vai a /login/expired com o motivo; não passa pelo layout de novo', async () => {
    server.use(http.get(`${API}/v1/me`, () => err('AUTH_SESSION_REVOKED', 401)));
    await expect(AppLayout({ children: null })).rejects.toThrow('REDIRECT:/login/expired?motivo=revogada');
    server.use(http.get(`${API}/v1/me`, () => err('AUTH_REQUIRED', 401)));
    await expect(AppLayout({ children: null })).rejects.toThrow('REDIRECT:/login/expired?motivo=expirada');
  });
  it('API fora do ar ou com erro: estado de erro com "Tentar de novo", sem conteúdo', async () => {
    server.use(http.get(`${API}/v1/me`, () => HttpResponse.error()));
    const a = await show();
    expect(screen.getByRole('button', { name: 'Tentar de novo' })).toBeInTheDocument();
    expect(screen.queryByText('conteúdo')).toBeNull();
    a.unmount();
    server.use(http.get(`${API}/v1/me`, () => err('INTERNAL', 500)));
    await show();
    expect(screen.getByRole('alert')).toBeInTheDocument();
  });
});
