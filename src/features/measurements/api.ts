import { apiBrowser } from '@/api/browser';
import { leaveSession } from '@/features/auth';
import type { MeasurementDto } from './series';

/** Falha da leitura das medidas. `kinds` traz as autorizações que faltam quando o código é CONSENT_REQUIRED. */
export type MeasurementFailure = { status: number; code: string | null; offline: boolean; kinds: string[] };
export type MeasurementResult = { ok: true; items: MeasurementDto[] } | ({ ok: false } & MeasurementFailure);

/** Tamanho de página pedido à rota 92 (o máximo do contrato). */
export const PAGE_LIMIT = 100;
/** Trava contra laço: no máximo 50 páginas (5.000 medidas) por leitura. */
export const MAX_PAGES = 50;

const codeOf = (body: unknown): string | null => {
  const c = (body as { error?: { code?: unknown } } | undefined)?.error?.code;
  return typeof c === 'string' ? c : null;
};

/** Junta `details[].kinds` do erro do contrato, sem repetir. */
export const kindsOf = (body: unknown): string[] => {
  const d = (body as { error?: { details?: unknown } } | undefined)?.error?.details;
  const items = Array.isArray(d) ? d : d && typeof d === 'object' ? [d] : [];
  const out = items.flatMap((i) => {
    const k = (i as { kinds?: unknown } | null)?.kinds;
    return Array.isArray(k) ? k.filter((x): x is string => typeof x === 'string') : [];
  });
  return [...new Set(out)];
};

const offlineNow = () => typeof navigator !== 'undefined' && navigator.onLine === false;

/**
 * Rota 92: todas as medidas do aluno, página a página (`limit` 100, seguindo `nextCursor`). A primeira falha encerra a
 * leitura e nada parcial é mostrado. Nenhum valor de medida vai para o console.
 */
export async function fetchAllMeasurements(athleteId: string): Promise<MeasurementResult> {
  const items: MeasurementDto[] = [];
  let cursor: string | undefined;
  const seen = new Set<string>();
  try {
    for (let page = 0; page < MAX_PAGES; page += 1) {
      const r = await apiBrowser.GET('/v1/athletes/{athleteId}/measurements', {
        params: { path: { athleteId }, query: cursor === undefined ? { limit: PAGE_LIMIT } : { limit: PAGE_LIMIT, cursor } },
      });
      if (r.response.status === 401) leaveSession(r.error);
      if (!r.response.ok || r.data === undefined) {
        return { ok: false, status: r.response.status, code: codeOf(r.error), offline: false, kinds: kindsOf(r.error) };
      }
      items.push(...r.data.items);
      const next = r.data.nextCursor;
      if (next === null || seen.has(next)) break;
      seen.add(next);
      cursor = next;
    }
    return { ok: true, items };
  } catch {
    return { ok: false, status: 0, code: null, offline: offlineNow(), kinds: [] };
  }
}
