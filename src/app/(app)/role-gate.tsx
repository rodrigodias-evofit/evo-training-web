import type { ReactNode } from 'react';
import { apiServer } from '@/api/server';
import { StateForbidden } from '@/components/states';
import type { Role } from '@/lib/nav';

/** O usuário tem algum dos papéis? Falha da API conta como "não" (fecha a tela). */
export async function hasSomeRole(roles: readonly Role[]): Promise<boolean> {
  try {
    const mine = (await (await apiServer()).GET('/v1/me')).data?.roles;
    return roles.some((r) => mine?.[r] === true);
  } catch {
    return false;
  }
}

/**
 * Confere no servidor o papel que a rota da API exige (`x-roles` do contrato) antes de mostrar a área.
 * A API continua recusando quem não pode; aqui a tela fecha antes de pedir os dados. O (app)/layout já tratou sessão vencida e termo pendente.
 * É uma função (não um componente) para o layout esperar a resposta e devolver a tela pronta, como catalog/layout.tsx.
 */
export async function roleGate(roles: readonly Role[], children: ReactNode): Promise<ReactNode> {
  return (await hasSomeRole(roles)) ? <>{children}</> : <StateForbidden />;
}
