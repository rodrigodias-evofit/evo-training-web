import type { ReactNode } from 'react';
import { roleGate } from '../role-gate';

/** Turmas: a lista (GET /v1/cohorts) é de administrador e treinador. Criar e mudar fica com o treinador (can-edit.ts e a API). */
export default async function CohortsLayout({ children }: { children: ReactNode }) {
  return roleGate(['admin', 'coach'], children);
}
