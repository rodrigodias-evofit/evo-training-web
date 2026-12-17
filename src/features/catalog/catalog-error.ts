import { errorText } from '@/features/shared';
import { messages } from '@/lib/messages.pt-BR';

/** Mensagem do catálogo para um erro do contrato; o que não for do catálogo cai no texto geral. */
export function catalogErrorText(r: { status: number; code: string | null; offline: boolean }): string {
  return (!r.offline && r.code && messages.catalog.errors[r.code]) || errorText(r);
}
