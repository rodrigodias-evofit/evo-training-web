import { apiBrowser } from '@/api/browser';
import type { components } from '@/api/schema';
import { leaveSession } from '@/features/auth';

export type SessionItem = components['schemas']['SessionListItem'];
export type SessionDetailData = components['schemas']['SessionDetail'];
export type SessionSet = components['schemas']['SessionSet'];
export type PainAlert = components['schemas']['PainAlertItem'];

/** Rota 65: sessões do aluno, a mais recente primeiro. */
export const fetchSessions = (athleteId: string, cursor?: string) =>
  apiBrowser.GET('/v1/athletes/{athleteId}/sessions', { params: { path: { athleteId }, query: { limit: 30, ...(cursor ? { cursor } : {}) } } });

/** Rota 66: uma sessão com as séries. */
export const fetchSession = (sessionId: string) => apiBrowser.GET('/v1/sessions/{sessionId}', { params: { path: { sessionId } } });

/** Rota 67: fila de alertas de dor não vistos. */
export const fetchPainAlerts = (cursor?: string) =>
  apiBrowser.GET('/v1/pain-alerts', { params: { query: { unseen: 'true', limit: 30, ...(cursor ? { cursor } : {}) } } });

export type SeenResult =
  | { ok: true }
  | { ok: false; status: number; code: string | null; offline: boolean; kinds: string[] };

const kindsOf = (error: unknown): string[] => {
  const d = (error as { error?: { details?: unknown } } | undefined)?.error?.details;
  const items = Array.isArray(d) ? d : d && typeof d === 'object' ? [d] : [];
  return items.flatMap((i) => ((i as { kinds?: unknown })?.kinds instanceof Array ? ((i as { kinds: unknown[] }).kinds.filter((k) => typeof k === 'string') as string[]) : []));
};

/** Rota 68: marca o alerta como visto. Repetir a chamada também devolve 204. */
export async function markPainSeen(alertId: string): Promise<SeenResult> {
  try {
    const r = await apiBrowser.POST('/v1/pain-alerts/{alertId}/seen', { params: { path: { alertId } } });
    if (r.response.status === 401) leaveSession(r.error);
    if (r.response.ok) return { ok: true };
    const code = (r.error as { error?: { code?: unknown } } | undefined)?.error?.code;
    return { ok: false, status: r.response.status, code: typeof code === 'string' ? code : null, offline: false, kinds: kindsOf(r.error) };
  } catch {
    return { ok: false, status: 0, code: null, offline: typeof navigator !== 'undefined' && navigator.onLine === false, kinds: [] };
  }
}
