import { NextRequest, NextResponse } from 'next/server';
import { clearSession } from '@/lib/session';

/** Sessão revogada ou vencida: apaga o cookie e volta ao login com a mensagem. Rota pública (fica em /login) para não gerar laço. */
export async function GET(req: NextRequest) {
  const motivo = req.nextUrl.searchParams.get('motivo') === 'revogada' ? 'revogada' : 'expirada';
  const url = req.nextUrl.clone();
  url.pathname = '/login';
  url.search = `?motivo=${motivo}`;
  // Outro site não pode encerrar a sessão por link: só navegação do próprio site apaga o cookie.
  if (req.headers.get('sec-fetch-site') !== 'cross-site') await clearSession();
  const res = NextResponse.redirect(url);
  res.headers.set('cache-control', 'no-store');
  return res;
}
