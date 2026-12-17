import { headers } from 'next/headers';
import type { ReactNode } from 'react';
import { apiServer } from '@/api/server';
import { StateForbidden } from '@/components/states';
import { TeamTabs } from '@/features/team';
import { messages } from '@/lib/messages.pt-BR';

/** Só administrador entra na gestão da equipe. O (app)/layout já tratou sessão vencida e termo pendente. */
export default async function TeamLayout({ children }: { children: ReactNode }) {
  let admin = false;
  try {
    admin = (await (await apiServer()).GET('/v1/me')).data?.roles.admin === true;
  } catch {
    admin = false;
  }
  if (!admin) return <StateForbidden />;
  const path = (await headers()).get('x-evo-path') ?? '';
  return (
    <>
      <h1 className="mb-3 text-2xl font-semibold">{messages.team.title}</h1>
      <TeamTabs current={path.replace(/\/$/, '')} />
      {children}
    </>
  );
}
