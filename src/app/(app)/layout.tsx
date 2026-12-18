import { Activity, BookOpen, ClipboardList, History, LockKeyhole, ShieldCheck, UserRoundCog, UsersRound, Users, type LucideIcon } from 'lucide-react';
import { Brand } from '@/components/brand';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import type { ReactNode } from 'react';
import { apiServer } from '@/api/server';
import { LogoutButton, ReloadState } from '@/features/auth';
import { AccentSync } from '@/features/team';
import { itemsFor } from '@/lib/nav';
import { messages } from '@/lib/messages.pt-BR';
import { accentCss } from '@/lib/theme';

const navIcons: Record<string, LucideIcon> = {
  '/athletes': UsersRound, '/privacy/security': LockKeyhole, '/team': UserRoundCog, '/audit': History,
  '/catalog': BookOpen, '/pain-alerts': Activity, '/cohorts': Users, '/wods': ClipboardList, '/privacy/notice': ShieldCheck,
};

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
    <div className="gg-shell">
      {/* L-75: a CSP bloqueia o atributo style. A cor entra por <style nonce>, só se for #RRGGBB (senão vale o padrão). */}
      {!internal && <style nonce={nonce}>{accentCss(me.team.accentHex)}</style>}
      <AccentSync hex={me.team.accentHex} />
      <header className="gg-sidebar">
        <div className="min-w-0">
          <Brand />
          <div className="gg-team">{me.team.name}</div>
        </div>
        {items.length > 0 && (
          <nav aria-label={messages.nav.main}>
            <ul>
              {items.map((item) => {
                const Icon = navIcons[item.href];
                const active = path === item.href || path.startsWith(`${item.href}/`);
                return (
                  <li key={item.href}>
                    <a href={item.href} aria-current={active ? 'page' : undefined}>
                      {Icon && <Icon size={20} aria-hidden />}
                      {item.label}
                    </a>
                  </li>
                );
              })}
            </ul>
          </nav>
        )}
        <LogoutButton />
      </header>
      <main id="conteudo" className="min-w-0">{children}</main>
    </div>
  );
}
