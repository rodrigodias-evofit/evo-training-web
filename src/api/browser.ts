import createClient from 'openapi-fetch';
import type { paths } from './schema';

const MUTATING = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

/** O intermediário (/bff) acrescenta /v1, então troca `/bff/v1/` por `/bff/`. Ele também exige corpo JSON em rota que muda dado. */
async function bffFetch(input: Request): Promise<Response> {
  const url = input.url.replace('/bff/v1/', '/bff/');
  const body = MUTATING.has(input.method) ? ((await input.text()) || '{}') : undefined;
  const headers = new Headers(input.headers);
  if (body !== undefined) headers.set('content-type', 'application/json');
  return fetch(url, { method: input.method, headers, body, credentials: 'same-origin', cache: 'no-store' });
}

const origin = typeof location === 'undefined' ? '' : location.origin;

/** Cliente para componentes de cliente. Não tem token: o cookie HttpOnly segue sozinho para o /bff. */
export const apiBrowser = createClient<paths>({ baseUrl: `${origin}/bff`, fetch: bffFetch });
