import { messages } from '@/lib/messages.pt-BR';

const TABS = [
  { href: '/team', label: messages.team.tabs.settings },
  { href: '/team/users', label: messages.team.tabs.users },
  { href: '/team/invites', label: messages.team.tabs.invites },
  { href: '/team/ai', label: messages.team.tabs.ai }, // HIST-ET-028
] as const;

/** Navegação interna da gestão da equipe. `current` vem do caminho da página. */
export function TeamTabs({ current }: { current: string }) {
  return (
    <nav aria-label={messages.team.title} className="mb-6">
      <ul className="flex flex-col gap-1 sm:flex-row sm:gap-3">
        {TABS.map((t) => (
          <li key={t.href}>
            <a href={t.href} aria-current={current === t.href ? 'page' : undefined}
              className="inline-flex min-h-11 min-w-11 items-center rounded px-3 py-2 aria-[current=page]:font-semibold aria-[current=page]:underline focus-visible:outline-2 focus-visible:outline-offset-2">
              {t.label}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}
