import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import type { ReactNode } from 'react';
import { apiServer } from '@/api/server';
import { LogoutButton, ReloadState } from '@/features/auth';
import { AccentSync } from '@/features/team';
import { itemsFor } from '@/lib/nav';
import { messages } from '@/lib/messages.pt-BR';
import { accentCss } from '@/lib/theme';

const TERMS_PATH = '/privacy/terms';

export default async function AppLayout({ children }: { children: ReactNode }) {
  let r;
  try {
    r = await (await apiServer()).GET('/v1/me'); // sem cache: o papel e os termos valem para esta requisição
  } catch {
    r = undefined; // API fora do ar
  }
  if (r?.response.status === 401) {
    const revoked = (r.error as { error?: { code?: string } } | undefined)?.error?.code === 'AUTH_SESSION_REVOKED';
    redirect(`/login/expired?motivo=${revoked ? 'revogada' : 'expirada'}`);
  }
  const me = r?.data;
  if (!me) return <ReloadState />;

  const h = await headers();
  const path = h.get('x-evo-path') ?? '';
  const nonce = h.get('x-nonce') ?? undefined;
  // Navegação interna (RSC ou ação): o nonce novo não vale para a página aberta, então a cor vai por AccentSync.
  const internal = h.has('rsc') || h.has('next-action') || h.has('x-action-redirect'); // x-action-redirect: destino de um redirect() de ação (login, convite)
  const pending = me.termsPending.length > 0;
  if (pending && path !== TERMS_PATH) redirect(TERMS_PATH);
  const items = pending ? [] : itemsFor(me.roles);

  return (
    <div className="mx-auto w-full max-w-5xl p-4">
      {/* L-75: a CSP bloqueia o atributo style. A cor entra por <style nonce>, só se for #RRGGBB (senão vale o padrão). */}
      {!internal && <style nonce={nonce}>{accentCss(me.team.accentHex)}</style>}
      <AccentSync hex={me.team.accentHex} />
      <header className="flex flex-col gap-3 border-b border-gray-300 pb-3 sm:flex-row sm:flex-wrap sm:items-center">
        <span className="text-lg font-semibold">{me.team.name}</span>
        <nav aria-label={messages.nav.main} className="sm:flex-1">
          <ul className="flex flex-col gap-1 sm:flex-row sm:gap-3">
            {items.map((i) => (
              <li key={i.href}>
                <a href={i.href} aria-current={path === i.href || path.startsWith(`${i.href}/`) ? 'page' : undefined}
                  className="inline-flex min-h-11 min-w-11 items-center rounded px-3 py-2 aria-[current=page]:font-semibold aria-[current=page]:underline focus-visible:outline-2 focus-visible:outline-offset-2">
                  {i.label}
                </a>
              </li>
            ))}
          </ul>
        </nav>
        <LogoutButton />
      </header>
      <main id="conteudo" className="py-6">{children}</main>
    </div>
  );
}
