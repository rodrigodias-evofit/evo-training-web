import { cookies } from 'next/headers';
import { sessionCookieName, sessionCookieOptions } from './session-cookie';

export { secureCookie, sessionCookieName } from './session-cookie';

export async function setSession(token: string) {
  (await cookies()).set(sessionCookieName(), token, { ...sessionCookieOptions(), maxAge: 2_592_000 });
}
export async function getSessionToken(): Promise<string | null> {
  return (await cookies()).get(sessionCookieName())?.value ?? null;
}
export async function clearSession() { (await cookies()).delete({ name: sessionCookieName(), ...sessionCookieOptions() }); }
