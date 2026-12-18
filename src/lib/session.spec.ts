import { NextResponse } from 'next/server';
import { afterEach, describe, expect, it, vi } from 'vitest';

const jar = vi.hoisted(() => ({ current: null as unknown }));
vi.mock('next/headers', () => ({ cookies: async () => jar.current }));

import { assertWebEnv, envProblems } from './env-check';
import { clearSession, getSessionToken, secureCookie, sessionCookieName, setSession } from './session';

const fake = () => ({ set: vi.fn(), get: vi.fn(), delete: vi.fn() });
/** Pote de cookies real do Next: o teste lê o Set-Cookie que vai ao navegador. */
const realJar = () => { const res = NextResponse.next(); jar.current = res.cookies; return () => res.headers.get('set-cookie') ?? ''; };

afterEach(() => { vi.unstubAllEnvs(); });

describe('session (critério 3)', () => {
  it('fora de produção grava evo_session com HttpOnly, SameSite=Lax, Path=/, Max-Age=2592000 e sem Secure', async () => {
    const j = fake(); jar.current = j;
    vi.stubEnv('NODE_ENV', 'development');
    await setSession('tok');
    expect(j.set).toHaveBeenCalledWith('evo_session', 'tok', {
      httpOnly: true, secure: false, sameSite: 'lax', path: '/', maxAge: 2_592_000,
    });
  });
  it('fora de produção, COOKIE_SECURE=true liga o Secure e mantém o nome', async () => {
    vi.stubEnv('NODE_ENV', 'development');
    vi.stubEnv('COOKIE_SECURE', 'true');
    expect([sessionCookieName(), secureCookie()]).toEqual(['evo_session', true]);
  });
  it('lê e apaga o cookie; a remoção repete Path=/ e os atributos', async () => {
    const j = fake(); jar.current = j;
    j.get.mockReturnValue({ value: 'abc' });
    expect(await getSessionToken()).toBe('abc');
    expect(j.get).toHaveBeenCalledWith('evo_session');
    j.get.mockReturnValue(undefined);
    expect(await getSessionToken()).toBeNull();
    await clearSession();
    expect(j.delete).toHaveBeenCalledWith(expect.objectContaining({ name: 'evo_session', path: '/', httpOnly: true }));
  });
});

describe('session em produção (auditoria final)', () => {
  it('Set-Cookie: __Host-evo_session com Secure, Path=/, HttpOnly, SameSite=Lax e sem Domain', async () => {
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('COOKIE_SECURE', 'false'); // mesmo com a variável errada, produção grava Secure (a subida também recusa, abaixo)
    const header = realJar();
    await setSession('tok');
    const sc = header();
    expect(sc).toMatch(/^__Host-evo_session=tok;/);
    expect(sc).toMatch(/; Secure/);
    expect(sc).toMatch(/; Path=\/(;|$)/);
    expect(sc).toMatch(/; HttpOnly/);
    expect(sc).toMatch(/; SameSite=lax/i);
    expect(sc).toMatch(/; Max-Age=2592000/);
    expect(sc).not.toMatch(/domain=/i);
  });
  it('lê só o __Host-evo_session; o nome antigo não vale', async () => {
    vi.stubEnv('NODE_ENV', 'production');
    const j = fake(); jar.current = j;
    j.get.mockImplementation((n: string) => (n === '__Host-evo_session' ? { value: 'novo' } : n === 'evo_session' ? { value: 'velho' } : undefined));
    expect(await getSessionToken()).toBe('novo');
  });
  it('a remoção leva Secure e Path=/ (sem isso o navegador não apaga o __Host-)', async () => {
    vi.stubEnv('NODE_ENV', 'production');
    const header = realJar();
    await clearSession();
    const sc = header();
    expect(sc).toMatch(/^__Host-evo_session=;/);
    expect(sc).toMatch(/; Secure/);
    expect(sc).toMatch(/; Path=\/(;|$)/);
    expect(sc).toMatch(/Expires=Thu, 01 Jan 1970/);
    expect(sc).not.toMatch(/domain=/i);
  });
});

describe('checagem de ambiente da web', () => {
  it('recusa COOKIE_SECURE=false com NODE_ENV=production', () => {
    expect(envProblems({ NODE_ENV: 'production', COOKIE_SECURE: 'false' })).toHaveLength(1);
    expect(() => assertWebEnv({ NODE_ENV: 'production', COOKIE_SECURE: 'false' })).toThrow(/COOKIE_SECURE=false/);
  });
  it('aceita produção sem a variável ou com true, e COOKIE_SECURE=false fora de produção', () => {
    for (const env of [{ NODE_ENV: 'production' }, { NODE_ENV: 'production', COOKIE_SECURE: 'true' }, { NODE_ENV: 'development', COOKIE_SECURE: 'false' }, { NODE_ENV: 'test', COOKIE_SECURE: 'false' }])
      expect(() => assertWebEnv(env), JSON.stringify(env)).not.toThrow();
  });
  it('o servidor chama a checagem ao subir (src/instrumentation.ts)', async () => {
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('COOKIE_SECURE', 'false');
    const { register } = await import('@/instrumentation');
    expect(() => register()).toThrow(/COOKIE_SECURE=false/);
  });
  it('no servidor Node a subida termina com código 1 (o servidor não fica de pé respondendo 500)', async () => {
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('COOKIE_SECURE', 'false');
    vi.stubEnv('NEXT_RUNTIME', 'nodejs');
    const exit = vi.spyOn(process, 'exit').mockImplementation((() => undefined) as never);
    const err = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { register } = await import('@/instrumentation');
    register();
    expect(exit).toHaveBeenCalledWith(1);
    expect(err.mock.calls[0]?.[0]).toMatch(/COOKIE_SECURE=false/);
    vi.stubEnv('COOKIE_SECURE', 'true');
    exit.mockClear();
    register();
    expect(exit).not.toHaveBeenCalled();
  });
});
