import { http, HttpResponse } from 'msw';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { server } from '@/test/msw';

const jar = vi.hoisted(() => ({ set: vi.fn(), get: vi.fn(), delete: vi.fn() }));
vi.mock('next/headers', () => ({ cookies: async () => jar, headers: async () => new Headers() }));
vi.mock('next/navigation', () => ({ redirect: (to: string) => { throw new Error(`REDIRECT:${to}`); } }));

import { loginAction } from './actions';

const API = 'http://api.test';
const form = (email = 'a@exemplo.test') => { const f = new FormData(); f.set('email', email); f.set('password', 'x'); return f; };
const ok = { token: '0190a000-0000-7000-8000-000000000001.segredo', user: { id: '0190a000-0000-7000-8000-0000000000a1', name: 'A', email: 'a@exemplo.test', roles: { admin: false, coach: true, athlete: false } }, team: { name: 'E', accentHex: null } };
const me = (pending: unknown[]) => HttpResponse.json({ user: ok.user, roles: ok.user.roles, team: ok.team, termsPending: pending });
beforeEach(() => { vi.stubEnv('API_BASE_URL', API); jar.set.mockReset(); });

describe('loginAction', () => {
  it('senha errada: mantém o e-mail e não grava cookie', async () => {
    server.use(http.post(`${API}/v1/auth/login`, () => HttpResponse.json({ error: { code: 'AUTH_INVALID_CREDENTIALS', message: 'x', details: [], requestId: 'r', retryAfterSec: null } }, { status: 401 })));
    expect(await loginAction(null, form())).toEqual({ error: 'invalid', email: 'a@exemplo.test', retryAfterSec: null });
    expect(jar.set).not.toHaveBeenCalled();
  });
  it('bloqueio: devolve retryAfterSec do corpo e continua "invalid" (mesma mensagem)', async () => {
    server.use(http.post(`${API}/v1/auth/login`, () => HttpResponse.json({ error: { code: 'AUTH_INVALID_CREDENTIALS', message: 'x', details: [], requestId: 'r', retryAfterSec: 899 } }, { status: 401, headers: { 'retry-after': '899' } })));
    expect(await loginAction(null, form())).toEqual({ error: 'invalid', email: 'a@exemplo.test', retryAfterSec: 899 });
  });
  it('API fora do ar: erro genérico', async () => {
    server.use(http.post(`${API}/v1/auth/login`, () => HttpResponse.error()));
    expect(await loginAction(null, form())).toMatchObject({ error: 'error' });
  });
  it('sem termo pendente vai a /athletes; o cookie é gravado com o token', async () => {
    server.use(http.post(`${API}/v1/auth/login`, () => HttpResponse.json(ok)), http.get(`${API}/v1/me`, () => me([])));
    await expect(loginAction(null, form())).rejects.toThrow('REDIRECT:/athletes');
    expect(jar.set).toHaveBeenCalledWith('evo_session', ok.token, expect.objectContaining({ httpOnly: true }));
  });
  it('com termo pendente vai a /privacy/terms', async () => {
    server.use(http.post(`${API}/v1/auth/login`, () => HttpResponse.json(ok)), http.get(`${API}/v1/me`, () => me([{ docKind: 'terms', version: 1 }])));
    await expect(loginAction(null, form())).rejects.toThrow('REDIRECT:/privacy/terms');
  });
});
