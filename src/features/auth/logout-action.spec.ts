import { http, HttpResponse } from 'msw';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { server } from '@/test/msw';

const jar = vi.hoisted(() => ({ set: vi.fn(), get: vi.fn(), delete: vi.fn() }));
vi.mock('next/headers', () => ({ cookies: async () => jar, headers: async () => new Headers() }));
const redirect = vi.hoisted(() => vi.fn((to: string) => { throw new Error(`REDIRECT:${to}`); }));
vi.mock('next/navigation', () => ({ redirect }));

import { logoutAction } from './logout-action';

const API = 'http://api.test';
beforeEach(() => { vi.stubEnv('API_BASE_URL', API); jar.get.mockReturnValue({ value: 'tok-secreto' }); });
afterEach(() => { vi.unstubAllEnvs(); jar.delete.mockReset(); });

describe('sair', () => {
  it('chama POST /v1/auth/logout com o token do cookie, apaga o cookie e vai ao login', async () => {
    let auth: string | null = null;
    server.use(http.post(`${API}/v1/auth/logout`, ({ request }) => { auth = request.headers.get('authorization'); return new HttpResponse(null, { status: 204 }); }));
    await expect(logoutAction()).rejects.toThrow('REDIRECT:/login');
    expect(auth).toBe('Bearer tok-secreto');
    expect(jar.delete).toHaveBeenCalledWith(expect.objectContaining({ name: 'evo_session', path: '/' }));
  });
  it('apaga o cookie mesmo quando a API responde 500', async () => {
    server.use(http.post(`${API}/v1/auth/logout`, () => HttpResponse.json({}, { status: 500 })));
    await expect(logoutAction()).rejects.toThrow('REDIRECT:/login');
    expect(jar.delete).toHaveBeenCalledWith(expect.objectContaining({ name: 'evo_session', path: '/' }));
  });
  it('apaga o cookie mesmo quando a API está fora do ar', async () => {
    server.use(http.post(`${API}/v1/auth/logout`, () => HttpResponse.error()));
    await expect(logoutAction()).rejects.toThrow('REDIRECT:/login');
    expect(jar.delete).toHaveBeenCalledWith(expect.objectContaining({ name: 'evo_session', path: '/' }));
  });
});
