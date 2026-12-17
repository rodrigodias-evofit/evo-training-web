import { cookies } from 'next/headers';

export const SESSION_COOKIE = 'evo_session';
export const secureCookie = () => (process.env.COOKIE_SECURE ?? 'true') === 'true';

export async function setSession(token: string) {
  (await cookies()).set(SESSION_COOKIE, token, {
    httpOnly: true, secure: secureCookie(), sameSite: 'lax', path: '/', maxAge: 2_592_000,
  });
}
export async function getSessionToken(): Promise<string | null> {
  return (await cookies()).get(SESSION_COOKIE)?.value ?? null;
}
export async function clearSession() { (await cookies()).delete(SESSION_COOKIE); }
