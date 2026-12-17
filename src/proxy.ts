import { NextResponse, type NextRequest } from 'next/server';

const PUBLIC = [/^\/login(\/|$)/, /^\/invite\//, /^\/reset(\/|$)/, /^\/_next\//, /^\/favicon/, /^\/bff\//]; // `/login-x` NÃO é público; /bff/ responde 401 por conta própria

export function buildCsp(nonce: string, dev = process.env.NODE_ENV !== 'production') {
  return [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${dev ? " 'unsafe-eval'" : ''}`,
    `style-src 'self' 'nonce-${nonce}'`,
    "img-src 'self' data: blob:",
    "frame-ancestors 'none'",
    "base-uri 'self'",
    "form-action 'self'",
  ].join('; ');
}

export function proxy(req: NextRequest) {
  const nonce = btoa(crypto.randomUUID());
  const csp = buildCsp(nonce);
  const { pathname } = req.nextUrl;
  let res: NextResponse;
  if (!PUBLIC.some((p) => p.test(pathname)) && !req.cookies.get('evo_session')) {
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
