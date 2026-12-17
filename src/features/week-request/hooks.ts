'use client';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { nav } from '@/features/auth';
import { attempt, useDetail, type Detail } from '@/features/shared';
import { createWeek, deleteWeekVersion, fetchIntentOptions, fetchWeekVersion, type CreateWeekBody, type Failure, type IntentOptions, type WeekVersion } from './api';
import { createKeyHolder, keepsKey } from './key-holder';

export const POLL_MS = 2000;

/**
 * Repete `tick` a cada `ms` enquanto `active` for verdadeiro.
 * Para quando `active` fica falso, quando a aba some da tela (e volta com uma consulta na hora) e quando o componente sai.
 * Nunca deixa duas consultas em andamento ao mesmo tempo.
 */
export function usePolling(active: boolean, tick: () => Promise<void>, ms: number = POLL_MS) {
  const tickRef = useRef(tick);
  useEffect(() => { tickRef.current = tick; });
  useEffect(() => {
    if (!active) return;
    let stopped = false;
    let running = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const visible = () => document.visibilityState !== 'hidden';
    const schedule = () => {
      if (stopped || running || timer !== undefined || !visible()) return;
      timer = setTimeout(() => { timer = undefined; void run(); }, ms);
    };
    const run = async () => {
      if (stopped || running || !visible()) return;
      running = true;
      try { await tickRef.current(); } finally { running = false; }
      schedule();
    };
    const onVisibility = () => {
      if (visible()) { clearTimeout(timer); timer = undefined; void run(); } else { clearTimeout(timer); timer = undefined; }
    };
    document.addEventListener('visibilitychange', onVisibility);
    schedule();
    return () => { stopped = true; clearTimeout(timer); document.removeEventListener('visibilitychange', onVisibility); };
  }, [active, ms]);
}

export const isGenerating = (v: WeekVersion | null | undefined) => v?.generation?.status === 'queued' || v?.generation?.status === 'running';

/** Lê a versão (rota 50) e, enquanto a IA monta a semana, consulta de 2 em 2 segundos. Sair e voltar lê o estado de novo. */
export function useWeekVersion(versionId: string) {
  const detail = useDetail(() => fetchWeekVersion(versionId));
  const data = detail.state.status === 'ready' ? detail.state.data : null;
  const coachVersion = data && data.view === 'coach' ? data : null;
  const generating = isGenerating(coachVersion);
  usePolling(generating, async () => { await detail.reload(true); });
  return { ...detail, version: coachVersion, athleteView: data !== null && data.view !== 'coach', generating };
}

/** Intenções, recomendação e restrições da rota 47. A data nova pede de novo, sem apagar o que já está na tela. */
export function useIntentOptions(athleteId: string, startDate: string) {
  const [state, setState] = useState<Detail<IntentOptions>>({ status: 'loading' });
  const seq = useRef(0);
  const load = useCallback(async (date: string, quiet: boolean) => {
    const mine = ++seq.current;
    const r = await attempt(() => fetchIntentOptions(athleteId, date || undefined));
    if (mine !== seq.current) return;
    if (r.ok) return setState({ status: 'ready', data: r.data });
    const failure: Detail<IntentOptions> = r.offline ? { status: 'offline' } : r.status === 401 ? { status: 'revoked' } : r.status === 403 ? { status: 'forbidden' } : r.status === 404 ? { status: 'notFound' } : { status: 'error' };
    setState((prev) => (quiet && prev.status === 'ready' && failure.status !== 'revoked' ? prev : failure));
  }, [athleteId]);
  // O setState de `load` só roda depois da resposta da API, nunca dentro do efeito.
  // eslint-disable-next-line react-hooks/set-state-in-effect -- consulta a API e grava o resultado depois do await
  useEffect(() => { void load(startDate, true); }, [load, startDate]);
  const reload = async (quiet = false) => {
    if (!quiet) setState({ status: 'loading' });
    await load(startDate, quiet);
  };
  return { state, reload };
}

export type ManualPhase = 'idle' | 'asking' | 'working';
/**
 * "Montar à mão" durante a espera da IA (L-104): apaga o rascunho (rota 58) e cria outro vazio (rota 48), com a mesma data e intenção.
 * Uma falha no meio repete só o que falta, e a criação reutiliza a mesma Idempotency-Key.
 */
export function useManualInstead(version: WeekVersion) {
  const [phase, setPhase] = useState<ManualPhase>('idle');
  const [error, setError] = useState<string | null>(null);
  const holder = useMemo(() => createKeyHolder(), []);
  const busy = useRef(false);
  const deleted = useRef(false);
  const body = useMemo<CreateWeekBody>(() => ({
    startDate: version.startDate, intent: version.intent, startedFrom: 'empty',
    ...(version.restrictionConfirmedAt ? { restrictionConfirmed: true } : {}),
  }), [version.startDate, version.intent, version.restrictionConfirmedAt]);
  const run = useCallback(async (texts: { half: string; gone: string; fail: (r: Failure) => string }) => {
    if (busy.current) return;
    busy.current = true;
    setPhase('working');
    setError(null);
    try {
      if (!deleted.current) {
        const d = await deleteWeekVersion(version.versionId);
        if (!d.ok && d.status !== 404) { setError(texts.gone); setPhase('asking'); return; }
        deleted.current = true;
      }
      const key = holder.keyFor({ versionId: version.versionId, body });
      const r = await createWeek(version.athleteId, body, key);
      if (r.ok) { holder.done(); nav.goTo(`/weeks/${r.data.versionId}`); return; }
      if (!keepsKey(r)) holder.done();
      setError(`${texts.half} ${texts.fail(r)}`);
      setPhase('asking');
    } finally {
      busy.current = false;
    }
  }, [body, holder, version.athleteId, version.versionId]);
  return { phase, setPhase, error, run };
}
