import { NextResponse, type NextRequest } from 'next/server';
import { sessionCookieName } from '@/lib/session-cookie';

const PUBLIC = [/^\/privacy\/notice\/?$/, /^\/login(\/|$)/, /^\/invite(\/|$)/, /^\/reset(\/|$)/, /^\/_next\//, /^\/favicon/, /^\/bff\//]; // `/login-x` NÃO é público; /bff/ responde 401 por conta própria

export function buildCsp(nonce: string, dev = process.env.NODE_ENV !== 'production') {
  return [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${dev ? " 'unsafe-eval'" : ''}`,
    `style-src 'self' 'nonce-${nonce}'`,
    "img-src 'self' data: blob:",
    "object-src 'none'",
    "frame-ancestors 'none'",
    "base-uri 'self'",
    "form-action 'self'",
  ].join('; ');
}

/**
 * Convite e redefinição trazem o código no endereço (`/invite/<código>`, `/reset?token=<código>`). O servidor
 * troca esse endereço por `/invite#<código>` e `/reset#<código>`: o fragmento não vai ao servidor, nem em `Referer`,
 * e a página renderizada não leva o código no HTML nem nos dados da página (RSC). O componente de cliente lê o
 * fragmento, tira-o da barra de endereço e guarda o código só na memória.
 */
function codeInAddress(req: NextRequest): { to: string; code: string } | null {
  const { pathname, searchParams } = req.nextUrl;
  const m = /^\/invite\/([^/]+)\/?$/.exec(pathname);
  if (m) return { to: '/invite', code: m[1]! };
  const t = pathname === '/reset' ? searchParams.get('token') : null;
  return t ? { to: '/reset', code: encodeURIComponent(t) } : null;
}

export function proxy(req: NextRequest) {
  const nonce = btoa(crypto.randomUUID());
  const csp = buildCsp(nonce);
  const { pathname } = req.nextUrl;
  let res: NextResponse;
  const secret = PUBLIC.some((p) => p.test(pathname)) ? codeInAddress(req) : null;
  if (secret) {
    const url = new URL(secret.to, req.url);
    url.hash = secret.code;
    res = NextResponse.redirect(url, 307);
    res.headers.set('Referrer-Policy', 'no-referrer');
    res.headers.set('Cache-Control', 'no-store');
  } else if (!PUBLIC.some((p) => p.test(pathname)) && !req.cookies.get(sessionCookieName())) {
    const url = req.nextUrl.clone();
    url.pathname = '/login';
    res = NextResponse.redirect(url);
  } else {
    const headers = new Headers(req.headers);
    headers.set('x-nonce', nonce);
    headers.set('x-evo-path', pathname); // o layout (app) usa o caminho para trancar a navegação enquanto há termo pendente; o valor do cliente é sobrescrito
    headers.set('content-security-policy', csp); // o Next lê o nonce daqui e o aplica aos próprios scripts
    res = NextResponse.next({ request: { headers } });
  }
  res.headers.set('Content-Security-Policy', csp);
  return res;
}
// O proxy não valida o token. Quem valida é a API.
export const config = { matcher: ['/((?!favicon.ico).*)'] };
