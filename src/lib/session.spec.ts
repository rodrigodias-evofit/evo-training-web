import { afterEach, describe, expect, it, vi } from 'vitest';

const jar = { set: vi.fn(), get: vi.fn(), delete: vi.fn() };
vi.mock('next/headers', () => ({ cookies: async () => jar }));

import { clearSession, getSessionToken, secureCookie, setSession } from './session';

afterEach(() => { vi.unstubAllEnvs(); jar.set.mockReset(); jar.get.mockReset(); jar.delete.mockReset(); });

describe('session (critério 3)', () => {
  it('grava evo_session com HttpOnly, SameSite=Lax, Path=/ e Max-Age=2592000', async () => {
    vi.stubEnv('COOKIE_SECURE', 'false');
    await setSession('tok');
    expect(jar.set).toHaveBeenCalledWith('evo_session', 'tok', {
      httpOnly: true, secure: false, sameSite: 'lax', path: '/', maxAge: 2_592_000,
    });
  });
  it('com COOKIE_SECURE=true leva Secure; sem a variável, o padrão é Secure', async () => {
    vi.stubEnv('COOKIE_SECURE', 'true');
    await setSession('tok');
    expect(jar.set.mock.calls[0]?.[2]).toMatchObject({ secure: true });
    vi.stubEnv('COOKIE_SECURE', undefined as unknown as string);
    delete process.env.COOKIE_SECURE;
    expect(secureCookie()).toBe(true);
  });
  it('lê e apaga o cookie', async () => {
    jar.get.mockReturnValue({ value: 'abc' });
    expect(await getSessionToken()).toBe('abc');
    jar.get.mockReturnValue(undefined);
    expect(await getSessionToken()).toBeNull();
    await clearSession();
    expect(jar.delete).toHaveBeenCalledWith('evo_session');
  });
});
