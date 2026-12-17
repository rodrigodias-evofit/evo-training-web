import type { components } from '@/api/schema';
import { messages } from '@/lib/messages.pt-BR';

export type AuditAction = components['schemas']['AuditItem']['action'];
/** Lista das ações com rótulo; um teste confere que ela é igual à do contrato. */
export const AUDIT_ACTIONS = Object.keys(messages.audit.action) as AuditAction[];

export interface Filters { action: AuditAction | ''; actor: string; from: string; to: string }
export const NO_FILTERS: Filters = { action: '', actor: '', from: '', to: '' };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DAY = /^(\d{4})-(\d{2})-(\d{2})$/;
const MAX_DAYS = 366;
const DAY_MS = 86_400_000;
// Brasília não tem horário de verão desde 2019: o deslocamento é fixo.
const OFFSET = '-03:00';

/** Dia civil `AAAA-MM-DD` válido, em milissegundos UTC da meia-noite; ou `null`. */
function dayMs(s: string): number | null {
  const m = DAY.exec(s);
  if (!m) return null;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const t = Date.UTC(y, mo - 1, d);
  const back = new Date(t);
  return back.getUTCFullYear() === y && back.getUTCMonth() === mo - 1 && back.getUTCDate() === d ? t : null;
}
const stamp = (ms: number) => `${new Date(ms).toISOString().slice(0, 10)}T00:00:00${OFFSET}`;

export const isDay = (s: string) => dayMs(s) !== null;

/** Período em dias vira intervalo no horário de Brasília: `from` é a meia-noite do primeiro dia e `to` (exclusivo) é a meia-noite depois do último. */
export function periodRange(from: string, to: string): { from?: string; to?: string } {
  const f = dayMs(from);
  const t = dayMs(to);
  return { ...(f !== null ? { from: stamp(f) } : {}), ...(t !== null ? { to: stamp(t + DAY_MS) } : {}) };
}

export type PeriodProblem = 'order' | 'tooLong' | null;
export function periodProblem(from: string, to: string): PeriodProblem {
  const f = dayMs(from);
  const t = dayMs(to);
  if (f === null || t === null) return null;
  if (f > t) return 'order';
  return (t + DAY_MS - f) / DAY_MS > MAX_DAYS ? 'tooLong' : null;
}

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? '';

/** Lê `?action=&actor=&from=&to=`; valor malformado vira filtro vazio. */
export function parseFilters(sp: Record<string, string | string[] | undefined> | URLSearchParams): Filters {
  const get = (k: string) => (sp instanceof URLSearchParams ? (sp.get(k) ?? '') : one(sp[k]));
  const action = get('action');
  const actor = get('actor');
  return {
    action: (AUDIT_ACTIONS as string[]).includes(action) ? (action as AuditAction) : '',
    actor: UUID.test(actor) ? actor : '',
    from: isDay(get('from')) ? get('from') : '',
    to: isDay(get('to')) ? get('to') : '',
  };
}

export function filtersToSearch(f: Filters): string {
  const p = new URLSearchParams();
  for (const k of ['action', 'actor', 'from', 'to'] as const) if (f[k]) p.set(k, f[k]);
  const s = p.toString();
  return s ? `?${s}` : '';
}
