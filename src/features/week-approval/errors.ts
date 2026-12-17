import { errorText } from '@/features/shared';
import { messages } from '@/lib/messages.pt-BR';
import type { Failure } from './api';

const m = messages.weekApproval;

/** Texto em português para uma recusa das rotas 56 e 57 (ou erro de rede). */
export function approvalErrorText(r: Failure): string {
  if (r.offline || r.status === 0 || r.status === 429) return errorText(r);
  return (r.code && m.errors[r.code]) || errorText(r);
}
