import { http, HttpResponse } from 'msw';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { server } from '@/test/msw';

vi.mock('next/headers', () => ({ cookies: async () => ({ get: vi.fn(), set: vi.fn(), delete: vi.fn() }), headers: async () => new Headers() }));

import { confirmResetAction, requestResetAction } from './actions';

const API = 'http://api.test';
const err = (code: string, status: number) => HttpResponse.json({ error: { code, message: 'x', details: [], requestId: 'r', retryAfterSec: null } }, { status });
beforeEach(() => { vi.stubEnv('API_BASE_URL', API); });

describe('requestResetAction', () => {
  it('202 vira ok, igual para qualquer e-mail', async () => {
    server.use(http.post(`${API}/v1/auth/password-reset/request`, () => new HttpResponse(null, { status: 202 })));
    expect(await requestResetAction('qualquer@exemplo.test')).toEqual({ ok: true });
  });
  it('400, 429 e rede', async () => {
    server.use(http.post(`${API}/v1/auth/password-reset/request`, () => err('VALIDATION_FAILED', 400)));
    expect(await requestResetAction('x')).toEqual({ ok: false, reason: 'validation' });
    server.use(http.post(`${API}/v1/auth/password-reset/request`, () => err('RATE_LIMITED', 429)));
    expect(await requestResetAction('x@exemplo.test')).toEqual({ ok: false, reason: 'limited' });
    server.use(http.post(`${API}/v1/auth/password-reset/request`, () => HttpResponse.error()));
    expect(await requestResetAction('x@exemplo.test')).toEqual({ ok: false, reason: 'error' });
  });
});

describe('confirmResetAction', () => {
  it('204 vira ok e o código vai no corpo', async () => {
    let sent: unknown;
    server.use(http.post(`${API}/v1/auth/password-reset/confirm`, async ({ request }) => { sent = await request.json(); return new HttpResponse(null, { status: 204 }); }));
    expect(await confirmResetAction('abc.def', 'outra-senha-10')).toEqual({ ok: true });
    expect(sent).toEqual({ token: 'abc.def', newPassword: 'outra-senha-10' });
  });
  it('410, 422 e rede', async () => {
    server.use(http.post(`${API}/v1/auth/password-reset/confirm`, () => err('TOKEN_INVALID', 410)));
    expect(await confirmResetAction('a', 'outra-senha-10')).toEqual({ ok: false, reason: 'invalid' });
    server.use(http.post(`${API}/v1/auth/password-reset/confirm`, () => err('PASSWORD_WEAK', 422)));
    expect(await confirmResetAction('a', 'curta')).toEqual({ ok: false, reason: 'weak' });
    server.use(http.post(`${API}/v1/auth/password-reset/confirm`, () => HttpResponse.error()));
    expect(await confirmResetAction('a', 'outra-senha-10')).toEqual({ ok: false, reason: 'error' });
  });
});
