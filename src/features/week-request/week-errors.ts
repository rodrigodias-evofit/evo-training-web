import { errorText } from '@/features/shared';
import { messages } from '@/lib/messages.pt-BR';
import type { Failure } from './api';

const m = messages.weekRequest;

/** `missing` do contrato (goal, level…) em português, separado por vírgula. */
export function missingFields(missing: unknown): string {
  const list = Array.isArray(missing) ? missing.filter((x): x is string => typeof x === 'string') : [];
  return list.map((f) => m.profileField[f] ?? f).join(', ');
}

/** Texto em português para uma recusa da rota 48 (ou de erro de rede). Nenhuma recusa fala de lesão. */
export function createWeekErrorText(r: Failure): string {
  if (r.offline || r.status === 0 || (r.status === 429 && r.code !== 'AI_USER_LIMIT')) return errorText(r);
  const d = r.details;
  switch (r.code) {
    case 'PROFILE_INCOMPLETE': return m.profileIncomplete(missingFields(d.missing));
    case 'WEEK_RULE_VIOLATION': return (typeof d.reason === 'string' && m.ruleReason[d.reason]) || m.errors.WEEK_RULE_VIOLATION!;
    case 'VALIDATION_FAILED': return d.field === 'startedFrom' ? m.errors.noPrevious! : errorText(r);
    default: return (r.code && m.errors[r.code]) || errorText(r);
  }
}
