import { headers } from 'next/headers';
import type { ReactNode } from 'react';
import { roleGate } from '../role-gate';

const BOARD = /^\/wods\/[^/]+\/board\/?$/;

/** WOD: lista, criação e edição só do treinador. O quadro (GET /v1/wods/{wodId}/board) também abre para o aluno. */
export default async function WodsLayout({ children }: { children: ReactNode }) {
  const path = (await headers()).get('x-evo-path') ?? ''; // o proxy grava o caminho real; o valor do cliente é sobrescrito
  return roleGate(BOARD.test(path) ? ['coach', 'athlete'] : ['coach'], children);
}
