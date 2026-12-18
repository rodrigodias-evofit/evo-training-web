import { render, screen } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { server } from '@/test/msw';

const jar = vi.hoisted(() => ({ get: vi.fn(() => ({ value: 'tok' })), set: vi.fn(), delete: vi.fn() }));
const hdrs = vi.hoisted(() => ({ path: '/athletes', nonce: 'nonce-teste', extra: {} as Record<string, string> }));
vi.mock('next/headers', () => ({ cookies: async () => jar, headers: async () => new Headers({ 'x-evo-path': hdrs.path, 'x-nonce': hdrs.nonce, ...hdrs.extra }) }));
vi.mock('next/navigation', () => ({
  redirect: (to: string) => { throw new Error(`REDIRECT:${to}`); },
  useRouter: () => ({ refresh: vi.fn() }),
}));

import AppLayout from './layout';

const API = 'http://api.test';
const roles = (r: Partial<Record<'admin' | 'coach' | 'athlete', boolean>>) => ({ admin: false, coach: false, athlete: false, ...r });
const me = (r: ReturnType<typeof roles>, pending: unknown[] = [], accentHex: string | null = null) =>
  HttpResponse.json({ user: { id: '0190a000-0000-7000-8000-0000000000a1', name: 'A', email: 'a@exemplo.test', roles: r }, roles: r, team: { name: 'Equipe Exemplo', accentHex }, termsPending: pending });
const err = (code: string, status: number) => HttpResponse.json({ error: { code, message: 'x', details: [], requestId: 'r', retryAfterSec: null } }, { status });
const show = async () => render(await AppLayout({ children: <p>conteúdo</p> }));

beforeEach(() => { vi.stubEnv('API_BASE_URL', API); hdrs.path = '/athletes'; hdrs.extra = {}; });

describe('layout (app)', () => {
  it('treinador vê Alunos, Segurança, Catálogo, Turmas e WOD; aluno só Segurança; tem botão Sair', async () => {
    server.use(http.get(`${API}/v1/me`, () => me(roles({ coach: true }))));
    const a = await show();
    expect(screen.getAllByRole('link').map((l) => l.textContent)).toEqual(['Alunos', 'Segurança', 'Catálogo', 'Alertas de dor', 'Turmas', 'WOD', 'Aviso de privacidade']);
    expect(screen.getByRole('link', { name: 'Alunos' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('button', { name: 'Sair' })).toBeInTheDocument();
    a.unmount();
    server.use(http.get(`${API}/v1/me`, () => me(roles({ athlete: true }))));
    await show();
    expect(screen.getAllByRole('link').map((l) => l.textContent)).toEqual(['Segurança', 'Aviso de privacidade']); // o aviso fica no menu de todos os papéis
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
  it('administrador vê o item Equipe; treinador não', async () => {
    server.use(http.get(`${API}/v1/me`, () => me(roles({ admin: true }))));
    const a = await show();
    expect(screen.getAllByRole('link').map((l) => l.textContent)).toEqual(['Alunos', 'Segurança', 'Equipe', 'Auditoria', 'Catálogo', 'Turmas', 'Aviso de privacidade']);
    a.unmount();
    server.use(http.get(`${API}/v1/me`, () => me(roles({ coach: true }))));
    await show();
    expect(screen.queryByRole('link', { name: 'Equipe' })).toBeNull();
  });
  it('em /team/users o item Equipe fica marcado como página atual', async () => {
    hdrs.path = '/team/users';
    server.use(http.get(`${API}/v1/me`, () => me(roles({ admin: true }))));
    await show();
    expect(screen.getByRole('link', { name: 'Equipe' })).toHaveAttribute('aria-current', 'page');
  });
  it('cor da equipe entra por <style nonce>, nunca por atributo style (L-75)', async () => {
    server.use(http.get(`${API}/v1/me`, () => me(roles({ admin: true }), [], '#1F6FEB')));
    const { container } = await show();
    const tag = container.querySelector('style');
    expect(tag?.textContent).toBe(':root{--accent:#1F6FEB;--accent-fg:#FFFFFF}');
    expect(tag?.getAttribute('nonce')).toBe('nonce-teste');
    expect(container.querySelector('[style]')).toBeNull();
  });
  it('navegação interna (RSC, ação ou redirect de ação) não manda <style>: o nonce novo não vale para a página aberta', async () => {
    server.use(http.get(`${API}/v1/me`, () => me(roles({ admin: true }), [], '#1F6FEB')));
    for (const extra of [{ rsc: '1' }, { 'next-action': 'abc' }, { 'x-action-redirect': '/athletes;push' }] as Record<string, string>[]) {
      hdrs.extra = extra;
      const { container, unmount } = await show();
      expect(container.querySelector('style')).toBeNull();
      unmount();
    }
  });
  it('cor fora do formato ou ausente usa o padrão neutro', async () => {
    server.use(http.get(`${API}/v1/me`, () => me(roles({ admin: true }), [], 'red;}body{x:y')));
    const a = await show();
    expect(a.container.querySelector('style')?.textContent).toBe(':root{--accent:#6B7280;--accent-fg:#FFFFFF}');
    a.unmount();
    server.use(http.get(`${API}/v1/me`, () => me(roles({ admin: true }), [], null)));
    const b = await show();
    expect(b.container.querySelector('style')?.textContent).toBe(':root{--accent:#6B7280;--accent-fg:#FFFFFF}');
  });
});
