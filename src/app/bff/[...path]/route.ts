import { NextRequest, NextResponse } from 'next/server';
import { identityHeaders } from '@/api/identity-headers';
import { getSessionToken } from '@/lib/session';
import { upstreamTimeoutMs } from '../upstream';

const MUTATING = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);
const FORWARD_REQUEST = ['idempotency-key', 'if-match', 'x-request-id'] as const;
const FORWARD_RESPONSE = ['content-disposition', 'etag', 'retry-after', 'x-request-id', 'x-content-type-options'] as const;
/** Rota 90 (HIST-ET-023): o link assinado é a credencial. O contrato manda chamá-la sem Authorization, então o token da sessão não segue. */
const SIGNED_LINK = /^photos\/[^/]+\/content$/;

/** Monta o caminho da API sem deixar um segmento sair de /v1 nem virar consulta. Devolve null se for suspeito. */
function apiPath(segments: string[]): string | null {
  const out: string[] = [];
  for (const raw of segments) {
    let seg: string;
    try { seg = decodeURIComponent(raw); } catch { return null; }
    if (seg === '' || seg === '.' || seg === '..' || /[/\\\x00-\x1f]/.test(seg)) return null;
    out.push(encodeURIComponent(seg));
  }
  return out.join('/');
}

async function handle(req: NextRequest, ctx: { params: Promise<{ path: string[] }> }) {
  const API = process.env.API_BASE_URL ?? 'http://127.0.0.1:4310';
  const site = req.headers.get('sec-fetch-site');
  const origin = req.headers.get('origin');
  let originHost: string | null = null;
  try { originHost = origin !== null ? new URL(origin).host : null; } catch { originHost = null; }
  const sameOrigin = site === 'same-origin' || (originHost !== null && originHost === req.headers.get('host'));
  if (!sameOrigin) return NextResponse.json({ error: { code: 'FORBIDDEN', message: 'Origem não permitida.', requestId: '' } }, { status: 403 });
  if (MUTATING.has(req.method) && !req.headers.get('content-type')?.startsWith('application/json'))
    return NextResponse.json({ error: { code: 'VALIDATION_FAILED', message: 'Conteúdo inválido.', requestId: '' } }, { status: 415 });
  const token = await getSessionToken();
  if (!token) return NextResponse.json({ error: { code: 'AUTH_REQUIRED', message: 'Entre na sua conta para continuar.', requestId: '' } }, { status: 401 });
  const { path } = await ctx.params;
  const safePath = apiPath(path);
  if (safePath === null) return NextResponse.json({ error: { code: 'NOT_FOUND', message: 'Página não encontrada.', requestId: '' } }, { status: 404 });
  const url = `${API}/v1/${safePath}${req.nextUrl.search}`;
  const headers: Record<string, string> = { 'content-type': 'application/json', ...identityHeaders(req.headers) };
  if (!(req.method === 'GET' && SIGNED_LINK.test(safePath))) headers.authorization = `Bearer ${token}`;
  // Ida: cabeçalhos que a API exige em rotas com idempotência, controle de revisão e rastreio.
  for (const h of FORWARD_REQUEST) { const v = req.headers.get(h); if (v) headers[h] = v; }
  let upstream: Response;
  try {
    upstream = await fetch(url, {
      method: req.method,
      headers,
      body: MUTATING.has(req.method) ? await req.text() : undefined,
      cache: 'no-store',
      // Sem tempo limite, uma API parada prende o pedido para sempre. Redirecionamento da API não é seguido (o token iria junto).
      signal: AbortSignal.timeout(upstreamTimeoutMs(safePath)),
      redirect: 'error',
    });
  } catch (e) {
    if ((e as { name?: unknown } | null)?.name === 'TimeoutError')
      return NextResponse.json({ error: { code: 'UPSTREAM_TIMEOUT', message: 'O sistema demorou para responder. Tente de novo em instantes.', requestId: '' } }, { status: 504 });
    return NextResponse.json({ error: { code: 'UPSTREAM_UNAVAILABLE', message: 'O sistema está fora do ar. Tente de novo em instantes.', requestId: '' } }, { status: 502 });
  }
  const out = new Headers({ 'content-type': upstream.headers.get('content-type') ?? 'application/json', 'cache-control': 'no-store' });
  // Volta: o navegador precisa de ETag (cache e If-Match), Retry-After (limites) e X-Request-Id (suporte).
  for (const h of FORWARD_RESPONSE) { const v = upstream.headers.get(h); if (v) out.set(h, v); }
  return new NextResponse(upstream.body, { status: upstream.status, headers: out });
}
export { handle as GET, handle as POST, handle as PUT, handle as PATCH, handle as DELETE };
