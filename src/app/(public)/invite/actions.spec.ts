import { http, HttpResponse } from 'msw';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { server } from '@/test/msw';

const jar = vi.hoisted(() => ({ set: vi.fn(), get: vi.fn(), delete: vi.fn() }));
const hdrs = vi.hoisted(() => ({ ua: '' }));
vi.mock('next/headers', () => ({ cookies: async () => jar, headers: async () => new Headers(hdrs.ua ? { 'user-agent': hdrs.ua } : {}) }));
vi.mock('next/navigation', () => ({ redirect: (to: string) => { throw new Error(`REDIRECT:${to}`); } }));

import { acceptInviteAction, inspectInviteAction } from './actions';

const API = 'http://api.test';
const TOKEN = '0190a000-0000-7000-8000-000000000001.segredo';
const err = (code: string, status: number) => HttpResponse.json({ error: { code, message: 'x', details: [], requestId: 'r', retryAfterSec: null } }, { status });
const input = { token: TOKEN, name: 'Pessoa Exemplo', password: 'senha-de-teste-10', acceptedDocs: [{ docKind: 'terms' as const, version: 1 }, { docKind: 'privacy' as const, version: 1 }] };
const session = { token: '0190a000-0000-7000-8000-000000000001.sessao', user: { id: '0190a000-0000-7000-8000-0000000000a1', name: 'P', email: 'p@exemplo.test', roles: { admin: false, coach: true, athlete: false } }, team: { name: 'E', accentHex: null } };
beforeEach(() => { vi.stubEnv('API_BASE_URL', API); jar.set.mockReset(); hdrs.ua = ''; });

describe('inspectInviteAction', () => {
  it('envia o código no corpo (não no endereço) e devolve os dados do convite', async () => {
    let url = ''; let sent: unknown;
    const info = { teamName: 'E', roles: { admin: false, coach: true, athlete: false }, emailMasked: 'p***@exemplo.test', documents: [] };
    server.use(http.post(`${API}/v1/auth/invites/inspect`, async ({ request }) => { url = request.url; sent = await request.json(); return HttpResponse.json(info); }));
    expect(await inspectInviteAction(TOKEN)).toEqual({ ok: true, info });
    expect(sent).toEqual({ token: TOKEN });
    expect(url).not.toContain('segredo');
  });
  it('410 vira "invalid"; 429 vira "limited"; falha de rede vira "error"', async () => {
    server.use(http.post(`${API}/v1/auth/invites/inspect`, () => err('TOKEN_INVALID', 410)));
    expect(await inspectInviteAction(TOKEN)).toEqual({ ok: false, reason: 'invalid' });
    server.use(http.post(`${API}/v1/auth/invites/inspect`, () => err('RATE_LIMITED', 429)));
    expect(await inspectInviteAction(TOKEN)).toEqual({ ok: false, reason: 'limited' });
    server.use(http.post(`${API}/v1/auth/invites/inspect`, () => HttpResponse.error()));
    expect(await inspectInviteAction(TOKEN)).toEqual({ ok: false, reason: 'error' });
  });
});

describe('acceptInviteAction', () => {
  it('sucesso: grava o cookie de sessão, envia deviceLabel (L-85) e vai a /athletes', async () => {
    hdrs.ua = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:133.0) Gecko/20100101 Firefox/133.0';
    let sent: Record<string, unknown> = {};
    server.use(http.post(`${API}/v1/auth/invites/accept`, async ({ request }) => { sent = (await request.json()) as Record<string, unknown>; return HttpResponse.json(session, { status: 201 }); }));
    await expect(acceptInviteAction(input)).rejects.toThrow('REDIRECT:/athletes');
    expect(jar.set).toHaveBeenCalledWith('evo_session', session.token, expect.objectContaining({ httpOnly: true }));
    expect(sent).toMatchObject({ token: TOKEN, client: 'web', deviceLabel: 'Firefox no Windows', acceptedDocs: input.acceptedDocs });
  });
  it.each([
    ['TOKEN_INVALID', 410, 'invalid'], ['PASSWORD_WEAK', 422, 'weak'], ['EMAIL_IN_USE', 409, 'email_in_use'],
    ['AGE_UNDER_18', 422, 'age'], ['VALIDATION_FAILED', 422, 'validation'], ['RATE_LIMITED', 429, 'limited'], ['INTERNAL', 500, 'error'],
  ])('%s (%i) vira "%s" e não grava cookie', async (code, status, reason) => {
    server.use(http.post(`${API}/v1/auth/invites/accept`, () => err(code, status)));
    expect(await acceptInviteAction(input)).toEqual({ ok: false, reason });
    expect(jar.set).not.toHaveBeenCalled();
  });
  it('API fora do ar: "error"', async () => {
    server.use(http.post(`${API}/v1/auth/invites/accept`, () => HttpResponse.error()));
    expect(await acceptInviteAction(input)).toEqual({ ok: false, reason: 'error' });
  });
});
