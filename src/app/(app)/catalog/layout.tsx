import type { ReactNode } from 'react';
import { apiServer } from '@/api/server';
import { StateForbidden } from '@/components/states';

/** Só administrador e treinador entram no catálogo. A API deixa o aluno ler; a tela fica restrita. O (app)/layout já tratou sessão vencida e termo pendente. */
export default async function CatalogLayout({ children }: { children: ReactNode }) {
  let allowed = false;
  try {
    const roles = (await (await apiServer()).GET('/v1/me')).data?.roles;
    allowed = roles?.admin === true || roles?.coach === true;
  } catch {
    allowed = false;
  }
  return allowed ? <>{children}</> : <StateForbidden />;
}
