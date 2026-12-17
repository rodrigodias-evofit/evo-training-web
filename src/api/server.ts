import { headers } from 'next/headers';
import createClient from 'openapi-fetch';
import { getSessionToken } from '@/lib/session';
import { identityHeaders } from './identity-headers';
import type { paths } from './schema';

/** Cliente para componentes de servidor e ações. O token vem do cookie HttpOnly e nunca vai ao navegador. */
export async function apiServer(token?: string | null) {
  const bearer = token === undefined ? await getSessionToken() : token;
  return createClient<paths>({
    baseUrl: process.env.API_BASE_URL ?? 'http://127.0.0.1:4310',
    headers: { ...(bearer ? { authorization: `Bearer ${bearer}` } : {}), ...identityHeaders(await headers()) },
    cache: 'no-store',
  });
}
