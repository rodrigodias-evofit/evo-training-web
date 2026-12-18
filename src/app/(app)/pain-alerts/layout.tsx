import type { ReactNode } from 'react';
import { roleGate } from '../role-gate';

/** Fila de alertas de dor: só o treinador (GET /v1/pain-alerts). */
export default async function PainAlertsLayout({ children }: { children: ReactNode }) {
  return roleGate(['coach'], children);
}
