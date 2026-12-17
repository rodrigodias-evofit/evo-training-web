'use client';
import { useEffect, useRef, useState } from 'react';
import { useSlowLoading } from '@/components/states/use-slow-loading';
import { attempt, useDetail } from '@/features/shared';
import { createNewVersion, fetchPdfMeta, isWorking, requestPdf } from './api';

export const POLL_MS = 3_000;
export const SLOW_PDF_MS = 30_000;

/**
 * Estado do PDF da versão. Consulta a cada 3 s enquanto está `pending` ou `rendering` e para sozinho no estado final.
 * Uma consulta que falha no meio da espera não apaga o que a tela mostra e a espera continua.
 */
export function usePdfMeta(versionId: string) {
  const detail = useDetail(() => fetchPdfMeta(versionId));
  const { state, reload } = detail;
  const working = state.status === 'ready' && isWorking(state.data.status);
  useEffect(() => {
    if (!working) return;
    const id = setInterval(() => { void reload(true); }, POLL_MS);
    return () => clearInterval(id);
  }, [working, reload]);
  const slowWait = useSlowLoading(working, SLOW_PDF_MS);
  return { ...detail, working, slowWait };
}

export type ActionResult = { ok: true } | { ok: false; code: string | null; offline: boolean; status: number };

/** Guarda a Idempotency-Key de uma ação: repete a mesma chave se a rede falhar e troca depois de uma resposta final. */
function useKey() {
  const key = useRef<string | null>(null);
  return { get: () => (key.current ??= crypto.randomUUID()), done: () => { key.current = null; } };
}

/** Pedir o PDF (rota 59). Depois do pedido a tela lê o estado de novo. */
export function useRequestPdf(versionId: string, onRequested: () => void) {
  const key = useKey();
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<Extract<ActionResult, { ok: false }> | null>(null);
  async function run() {
    if (busy) return;
    setBusy(true); setFailure(null);
    const r = await attempt(() => requestPdf(versionId, key.get()));
    setBusy(false);
    if (r.ok) { key.done(); onRequested(); return; }
    if (r.status !== 0 && r.status !== 429 && r.status !== 500) key.done(); // resposta final do servidor: a próxima tentativa começa com chave nova
    setFailure({ ok: false, code: r.code, offline: r.offline, status: r.status });
  }
  return { run, busy, failure };
}

/** Criar nova versão (rota 57). Devolve o id do rascunho para a tela abrir a revisão. */
export function useNewVersion(versionId: string, onCreated: (newId: string) => void) {
  const key = useKey();
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<Extract<ActionResult, { ok: false }> | null>(null);
  async function run() {
    if (busy) return;
    setBusy(true); setFailure(null);
    const r = await attempt(() => createNewVersion(versionId, key.get()));
    if (r.ok) { key.done(); onCreated(r.data.versionId); return; } // a tela sai daqui; o botão fica ocupado até a troca de página
    setBusy(false);
    if (r.status !== 0 && r.status !== 429 && r.status !== 500) key.done();
    setFailure({ ok: false, code: r.code, offline: r.offline, status: r.status });
  }
  return { run, busy, failure };
}
