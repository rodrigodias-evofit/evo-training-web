import { KINDS, type Kind } from './types';

export interface CatalogFilters { q: string; pattern: string; kind: Kind | ''; equipment: string; archived: boolean }
export const EMPTY_FILTERS: CatalogFilters = { q: '', pattern: '', kind: '', equipment: '', archived: false };

const CODE = /^[a-z_]{2,30}$/;
const first = (v: string | string[] | undefined): string => (Array.isArray(v) ? (v[0] ?? '') : (v ?? ''));

/** Lê os filtros do endereço e descarta o que não for conhecido. */
export function parseFilters(sp: Record<string, string | string[] | undefined>): CatalogFilters {
  const kind = first(sp.kind);
  const pattern = first(sp.pattern);
  const equipment = first(sp.equipment);
  return {
    q: first(sp.q).replace(/\0/g, '').trim().slice(0, 80),
    pattern: CODE.test(pattern) ? pattern : '',
    kind: (KINDS as readonly string[]).includes(kind) ? (kind as Kind) : '',
    equipment: CODE.test(equipment) ? equipment : '',
    archived: first(sp.archived) === '1',
  };
}

/** Texto de consulta do endereço (com "?" na frente), sem campos vazios. */
export function toQuery(f: CatalogFilters, extra: Record<string, string> = {}): string {
  const p = new URLSearchParams();
  if (f.q) p.set('q', f.q);
  if (f.pattern) p.set('pattern', f.pattern);
  if (f.kind) p.set('kind', f.kind);
  if (f.equipment) p.set('equipment', f.equipment);
  if (f.archived) p.set('archived', '1');
  for (const [k, v] of Object.entries(extra)) p.set(k, v);
  const s = p.toString();
  return s ? `?${s}` : '';
}
