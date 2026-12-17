'use client';
import { useState } from 'react';
import { useCursorList, useDetail } from '@/features/shared';
import { fetchPainAlerts, fetchSession, fetchSessions, markPainSeen, type PainAlert, type SessionItem } from './api';

export const useSessionList = (athleteId: string) => useCursorList<SessionItem>((cursor) => fetchSessions(athleteId, cursor));
export const useSessionDetail = (sessionId: string) => useDetail(() => fetchSession(sessionId));

export type SeenFailure = { alertId: string; athleteId: string; status: number; code: string | null; offline: boolean; kinds: string[] };

/**
 * Fila de alertas de dor. "Marcar como visto" tira o item da fila na hora; se a chamada falha, o item volta.
 * 404 (o alerta já não está na lista) tira o item de vez.
 */
export function usePainQueue() {
  const list = useCursorList<PainAlert>((cursor) => fetchPainAlerts(cursor));
  const [hidden, setHidden] = useState<ReadonlySet<string>>(new Set());
  const [failure, setFailure] = useState<SeenFailure | null>(null);
  const [gone, setGone] = useState(false);
  const setOne = (id: string, on: boolean) => setHidden((h) => { const n = new Set(h); if (on) n.add(id); else n.delete(id); return n; });

  async function markSeen(alert: PainAlert) {
    if (hidden.has(alert.id)) return;
    setFailure(null); setGone(false);
    setOne(alert.id, true); // otimista
    const r = await markPainSeen(alert.id);
    if (r.ok) return;
    if (r.status === 404) { setGone(true); return; } // já não está na fila: o item não volta
    setOne(alert.id, false); // erro: o item volta
    setFailure({ alertId: alert.id, athleteId: alert.athleteId, status: r.status, code: r.code, offline: r.offline, kinds: r.kinds });
  }
  const items = list.items.filter((i) => !hidden.has(i.id));
  return { ...list, items, markSeen, failure, gone, dismissFailure: () => setFailure(null) };
}
