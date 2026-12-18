import { apiBrowser } from '@/api/browser';
import type { components } from '@/api/schema';
import { leaveSession } from '@/features/auth';

export type Meal = components['schemas']['MealDto'];
export type MealSummary = components['schemas']['MealSummaryDto'];

/** Falha de uma leitura de refeição ou de foto. `kinds` traz as autorizações que faltam quando o código é CONSENT_REQUIRED. */
export type MealFailure = { status: number; code: string | null; offline: boolean; kinds: string[] };
export type MealResult<T> = { ok: true; data: T } | ({ ok: false } & MealFailure);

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
const thrown = (): MealFailure => ({ status: 0, code: null, offline: offlineNow(), kinds: [] });

async function run<T>(call: () => Promise<{ data?: T; error?: unknown; response: Response }>): Promise<MealResult<T>> {
  try {
    const r = await call();
    if (r.response.status === 401) leaveSession(r.error);
    if (r.response.ok && r.data !== undefined) return { ok: true, data: r.data };
    return { ok: false, status: r.response.status, code: codeOf(r.error), offline: false, kinds: kindsOf(r.error) };
  } catch {
    return { ok: false, ...thrown() };
  }
}

/** Rota 85: resumo do dia (no fuso da equipe) com as refeições do dia, por hora crescente. */
export const fetchMealDay = (athleteId: string, date: string) =>
  run(() => apiBrowser.GET('/v1/athletes/{athleteId}/meals/summary', { params: { path: { athleteId }, query: { date } } }));

/** Rota 89: link de 300 segundos para abrir a foto. */
export const fetchPhotoLink = (photoId: string) =>
  run(() => apiBrowser.GET('/v1/photos/{photoId}/link', { params: { path: { photoId } } }));

/** Formato exato do caminho devolvido pela rota 89 (o mesmo do contrato). */
const LINK = /^\/v1\/photos\/[0-9a-f-]{36}\/content\?exp=[0-9]{1,12}&u=[0-9a-f-]{36}\.[0-9a-f-]{36}&sig=[0-9a-f]{64}$/;

/**
 * Caminho no /bff para a url da rota 89. A política de conteúdo só aceita imagem do mesmo endereço, então o navegador
 * busca a foto pelo /bff (que não manda o token da sessão para a rota 90). Url fora do formato devolve null.
 */
export const bffPhotoPath = (url: string): string | null => (LINK.test(url) ? `/bff/${url.slice('/v1/'.length)}` : null);

/** Rota 90, pelo /bff: os bytes da foto viram um endereço `blob:` local, que quem chama libera depois. */
export async function fetchPhotoBlob(path: string): Promise<MealResult<Blob>> {
  try {
    const origin = typeof location === 'undefined' ? '' : location.origin;
    const r = await fetch(`${origin}${path}`, { credentials: 'same-origin', cache: 'no-store' });
    if (r.ok && (r.headers.get('content-type') ?? '').startsWith('image/jpeg')) return { ok: true, data: await r.blob() };
    const body: unknown = (r.headers.get('content-type') ?? '').includes('json') ? await r.json().catch(() => undefined) : undefined;
    if (r.status === 401) leaveSession(body);
    return { ok: false, status: r.ok ? 500 : r.status, code: codeOf(body), offline: false, kinds: kindsOf(body) };
  } catch {
    return { ok: false, ...thrown() };
  }
}
