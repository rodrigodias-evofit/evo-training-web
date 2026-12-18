import { NextRequest } from 'next/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { buildCsp, proxy } from './proxy';

const call = (path: string, cookie?: string) =>
  proxy(new NextRequest(`http://localhost:4311${path}`, { headers: cookie ? { cookie } : {} }));

afterEach(() => { vi.unstubAllEnvs(); });

describe('proxy (critérios 2 e 4b)', () => {
  it('/athletes sem cookie redireciona para /login', () => {
    const res = call('/athletes');
    expect(res.status).toBe(307);
    expect(new URL(res.headers.get('location')!).pathname).toBe('/login');
  });
  it('/login-x sem cookie redireciona para /login', () => {
    const res = call('/login-x');
    expect(res.status).toBe(307);
    expect(new URL(res.headers.get('location')!).pathname).toBe('/login');
  });
  it('/login e /login/ ficam públicos', () => {
    for (const p of ['/login', '/login/']) {
      const res = call(p);
      expect(res.headers.get('location')).toBeNull();
      expect(res.headers.get('x-middleware-next')).toBe('1');
    }
  });
  it('com cookie, /athletes segue', () => {
    const res = call('/athletes', 'evo_session=x');
    expect(res.headers.get('location')).toBeNull();
    expect(res.headers.get('x-middleware-next')).toBe('1');
  });
  it('em produção vale só o __Host-evo_session; o nome antigo leva ao login', () => {
    vi.stubEnv('NODE_ENV', 'production');
    expect(call('/athletes', '__Host-evo_session=x').headers.get('location')).toBeNull();
    expect(new URL(call('/athletes', 'evo_session=x').headers.get('location')!).pathname).toBe('/login');
  });
  it('x-evo-path leva o caminho real, mesmo que o cliente mande outro', () => {
    const res = proxy(new NextRequest('http://localhost:4311/athletes', { headers: { cookie: 'evo_session=x', 'x-evo-path': '/privacy/terms' } }));
    expect(res.headers.get('x-middleware-request-x-evo-path')).toBe('/athletes');
  });
  it('/login/expired é público (sessão vencida não pode gerar laço)', () => {
    expect(call('/login/expired?motivo=revogada').headers.get('location')).toBeNull();
  });
  it('/invite, /invite/<código> e /reset ficam públicos; /invitex e /resetx não', () => {
    for (const p of ['/invite', '/reset']) {
      const res = call(p);
      expect(res.headers.get('location')).toBeNull();
      expect(res.headers.get('x-middleware-next')).toBe('1');
    }
    for (const p of ['/invite/abc.def', '/reset?token=abc']) expect(new URL(call(p).headers.get('location')!).pathname).toMatch(/^\/(invite|reset)$/); // público: nunca vai ao login
    for (const p of ['/invitex', '/resetx']) expect(new URL(call(p).headers.get('location')!).pathname).toBe('/login');
  });
  it('/invite/<código> e /reset?token= viram /invite#<código> e /reset#<código> (o fragmento não vai ao servidor)', () => {
    const invite = call('/invite/0190a000.segredo');
    expect(invite.status).toBe(307);
    const to = new URL(invite.headers.get('location')!);
    expect([to.pathname, to.search, to.hash]).toEqual(['/invite', '', '#0190a000.segredo']);
    expect(invite.headers.get('referrer-policy')).toBe('no-referrer');
    expect(invite.headers.get('cache-control')).toBe('no-store');
    const reset = new URL(call('/reset?token=segredo.abc%2B').headers.get('location')!);
    expect([reset.pathname, reset.search, reset.hash]).toEqual(['/reset', '', '#segredo.abc%2B']);
    for (const p of ['/reset', '/reset?outro=1', '/invite', '/invite/']) expect(call(p).headers.get('location'), p).toBeNull();
  });
  it('/privacy/notice é público (aviso de privacidade, LGPD); /privacy/terms, /privacy/security e /privacy/notice-x pedem login', () => {
    for (const p of ['/privacy/notice', '/privacy/notice/']) {
      const res = call(p);
      expect(res.headers.get('location'), p).toBeNull();
      expect(res.headers.get('x-middleware-next')).toBe('1');
    }
    for (const p of ['/privacy/terms', '/privacy/security', '/privacy/notice-x', '/privacy/notice/x']) expect(new URL(call(p).headers.get('location')!).pathname, p).toBe('/login');
  });
  it('/bff/ não redireciona sem cookie (o BFF responde 401 sozinho)', () => {
    const res = call('/bff/athletes');
    expect(res.headers.get('location')).toBeNull();
  });
  it('toda resposta leva CSP com nonce novo, sem unsafe-inline e sem unsafe-eval em produção', () => {
    const a = call('/login').headers.get('content-security-policy')!;
    const b = call('/login').headers.get('content-security-policy')!;
    expect(a).not.toBe(b);
    expect(a).toMatch(/script-src 'self' 'nonce-[^']+' 'strict-dynamic'/);
    expect(buildCsp('n', false)).not.toMatch(/unsafe-/);
    expect(call('/athletes').headers.get('content-security-policy')).toContain("frame-ancestors 'none'");
  });
});
