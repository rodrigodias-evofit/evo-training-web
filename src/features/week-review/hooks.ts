'use client';
import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { errorText } from '@/features/shared';
import { messages } from '@/lib/messages.pt-BR';
import { getDiff, getVersion, putContent, putDecisions, validateStored } from './api';
import { draftReducer, fromVersion, kgItems, pendingItems, rebase, signature, toBody } from './draft';
import { clearStored, createKeyHolder, readStored, saveStored, type Stored } from './draft-store';
import type { Decision, DiffResponse, Draft, Validation, WeekVersion } from './types';

const m = messages.weekReview;
export type Phase = 'loading' | 'ready' | 'forbidden' | 'notFound' | 'offline' | 'error' | 'revoked';
export interface Notice { kind: 'saved' | 'error' | 'info'; text: string }
export interface Conflict { theirs: WeekVersion; theirsDraft: Draft }

/** Mensagem do contrato da semana; o que não for dela cai no texto geral. */
export function reviewErrorText(r: { status: number; code: string | null; offline: boolean }): string {
  if (!r.offline && r.status !== 429 && r.code && m.errors[r.code]) return m.errors[r.code]!;
  return errorText(r);
}
const phaseOf = (r: { status: number; offline: boolean }): Phase =>
  r.offline ? 'offline' : r.status === 401 ? 'revoked' : r.status === 403 ? 'forbidden' : r.status === 404 ? 'notFound' : 'error';

/** Diferença (rota 53). Recarrega quando a revisão muda, porque os ids dos itens mudam a cada gravação. */
export function useDiff(versionId: string, revision: number | null, enabled: boolean) {
  const [tick, setTick] = useState(0);
  const [state, setState] = useState<{ key: string; status: 'ready'; data: DiffResponse } | { key: string; status: 'error' | 'offline' } | null>(null);
  const key = `${versionId}:${revision}:${tick}`;
  useEffect(() => {
    if (!enabled || revision === null) return;
    let off = false;
    void (async () => {
      const r = await getDiff(versionId);
      if (!off) setState(r.ok ? { key, status: 'ready', data: r.data } : { key, status: r.offline ? 'offline' : 'error' });
    })();
    return () => { off = true; };
  }, [enabled, key, revision, versionId]);
  const current = state?.key === key ? state : null;
  return { status: current?.status ?? 'loading', data: current?.status === 'ready' ? current.data : null, retry: () => setTick((t) => t + 1) };
}

/** Todo o estado da tela de revisão: leitura, rascunho local, salvar, conflito, decisões e geração. */
export function useWeekReview(versionId: string) {
  const [phase, setPhase] = useState<Phase>('loading');
  const [version, setVersion] = useState<WeekVersion | null>(null);
  const [baseline, setBaseline] = useState<Draft>([]);
  const [draft, dispatch] = useReducer(draftReducer, []);
  const [validation, setValidation] = useState<Validation | null>(null);
  const [validationStatus, setValidationStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [restorable, setRestorable] = useState<Stored | null>(null);
  const [conflict, setConflict] = useState<Conflict | null>(null);
  const [busy, setBusy] = useState<null | 'save' | 'decide'>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const saveKeys = useRef(createKeyHolder());
  const decideKeys = useRef(createKeyHolder());
  const seq = useRef(0);

  const dirty = useMemo(() => phase === 'ready' && signature(draft) !== signature(baseline), [phase, draft, baseline]);
  const generating = version?.generation?.status === 'queued' || version?.generation?.status === 'running';
  const readOnly = version !== null && version.state !== 'draft' && version.state !== 'in_review';
  const editable = !readOnly && !generating && busy === null;

  const adopt = useCallback((v: WeekVersion, replaceDraft: boolean) => {
    const d = fromVersion(v);
    setVersion(v);
    setBaseline(d);
    if (replaceDraft) dispatch({ type: 'replace', draft: d });
  }, []);

  const refreshValidation = useCallback(async () => {
    setValidationStatus('loading');
    const r = await validateStored(versionId);
    if (r.ok) { setValidation(r.data); setValidationStatus('ready'); } else setValidationStatus('error');
  }, [versionId]);

  /** Lê a versão (rota 50). `keepDraft` guarda o que a pessoa digitou. Uma resposta antiga nunca troca a mais nova. */
  const load = useCallback(async (o: { quiet?: boolean; keepDraft?: boolean } = {}) => {
    const mine = (seq.current += 1);
    if (!o.quiet) setPhase('loading');
    const r = await getVersion(versionId);
    if (mine !== seq.current) return null;
    if (!r.ok) { setPhase((p) => (o.quiet && p === 'ready' && r.status !== 401 ? p : phaseOf(r))); return null; }
    adopt(r.data, !o.keepDraft);
    setPhase('ready');
    return r.data;
  }, [versionId, adopt]);

  useEffect(() => {
    void (async () => {
      const v = await load();
      if (!v) return;
      const s = readStored(versionId);
      if (s && v.state !== 'published' && v.state !== 'archived' && signature(s.draft) !== signature(fromVersion(v))) setRestorable(s); else clearStored(versionId);
      if (v.generation?.status !== 'queued' && v.generation?.status !== 'running') await refreshValidation();
    })();
  }, [load, refreshValidation, versionId]);

  useEffect(() => { // a IA monta a semana: confere de 2 em 2 segundos até terminar
    if (!generating) return;
    const id = setInterval(() => { void load({ quiet: true }); }, 2000);
    return () => clearInterval(id);
  }, [generating, load]);
  const wasGenerating = useRef(false);
  useEffect(() => {
    if (wasGenerating.current && !generating && phase === 'ready') void refreshValidation();
    wasGenerating.current = generating;
  }, [generating, phase, refreshValidation]);

  useEffect(() => { // cópia no aparelho: o texto sobrevive a sessão encerrada ou página recarregada
    if (dirty && version) { saveStored(versionId, { revision: version.revision, draft }); }
  }, [dirty, draft, version, versionId]);
  useEffect(() => {
    const on = () => { if (!dirty) void load({ quiet: true }); };
    window.addEventListener('online', on);
    return () => window.removeEventListener('online', on);
  }, [dirty, load]);

  const openConflict = useCallback(async () => {
    const r = await getVersion(versionId);
    if (!r.ok) { setNotice({ kind: 'error', text: `${reviewErrorText(r)} ${m.keptOnScreen}` }); return; }
    setConflict({ theirs: r.data, theirsDraft: fromVersion(r.data) });
    setNotice(null);
  }, [versionId]);

  const save = useCallback(async () => {
    if (!version || busy !== null) return;
    const kg = kgItems(draft);
    if (kg.length > 0) { setNotice({ kind: 'error', text: m.kgBlocked([...new Set(kg.map((i) => i.exerciseName))].join(', ')) }); return; }
    const body = toBody(draft);
    const key = saveKeys.current.keyFor({ revision: version.revision, body });
    setBusy('save');
    setNotice(null);
    const r = await putContent(versionId, version.revision, body, key);
    setBusy(null);
    if (r.ok) {
      saveKeys.current.done();
      clearStored(versionId);
      setRestorable(null);
      adopt(r.data.version, true);
      setValidation(r.data.validation);
      setValidationStatus('ready');
      setNotice({ kind: 'saved', text: m.saved(r.data.revision) });
      return;
    }
    if (r.code === 'REVISION_CONFLICT' || r.code === 'WEEK_NOT_EDITABLE') { await openConflict(); return; }
    setNotice({ kind: 'error', text: `${reviewErrorText(r)} ${m.keptOnScreen}` });
    if (r.code === 'WEEK_GENERATING') await load({ quiet: true, keepDraft: true });
  }, [version, busy, draft, versionId, adopt, openConflict, load]);

  const decide = useCallback(async (decisions: Decision[]) => {
    if (!version || busy !== null || dirty) return;
    const key = decideKeys.current.keyFor({ revision: version.revision, decisions });
    setBusy('decide');
    setNotice(null);
    const r = await putDecisions(versionId, version.revision, decisions, key);
    setBusy(null);
    if (r.ok) {
      decideKeys.current.done();
      adopt(r.data.version, true);
      setValidation(r.data.validation);
      setValidationStatus('ready');
      setNotice({ kind: 'saved', text: m.decided(decisions.length) });
      return;
    }
    setNotice({ kind: 'error', text: reviewErrorText(r) });
    if (r.code === 'REVISION_CONFLICT' || r.code === 'CHANGE_NOT_PENDING' || r.code === 'WEEK_NOT_EDITABLE') { decideKeys.current.done(); await load({ quiet: true }); await refreshValidation(); }
  }, [version, busy, dirty, versionId, adopt, load, refreshValidation]);

  const keepMine = useCallback(() => {
    if (!conflict) return;
    setVersion(conflict.theirs);
    setBaseline(conflict.theirsDraft);
    dispatch({ type: 'replace', draft: rebase(draft, conflict.theirsDraft) });
    setConflict(null);
    saveKeys.current.done();
    setNotice({ kind: 'info', text: m.conflictKeepDone });
    void refreshValidation();
  }, [conflict, draft, refreshValidation]);
  const useTheirs = useCallback(() => {
    if (!conflict) return;
    adopt(conflict.theirs, true);
    clearStored(versionId);
    setConflict(null);
    saveKeys.current.done();
    setNotice(null);
    void refreshValidation();
  }, [conflict, adopt, versionId, refreshValidation]);

  const discard = useCallback(() => {
    dispatch({ type: 'replace', draft: baseline });
    clearStored(versionId);
    setRestorable(null);
    saveKeys.current.done();
    setNotice(null);
  }, [baseline, versionId]);
  const restore = useCallback(() => {
    if (!restorable || !version) return;
    dispatch({ type: 'replace', draft: restorable.revision === version.revision ? restorable.draft : rebase(restorable.draft, baseline) });
    setRestorable(null);
  }, [restorable, version, baseline]);
  const dropRestorable = useCallback(() => { clearStored(versionId); setRestorable(null); }, [versionId]);

  const pending = useMemo(() => pendingItems(draft), [draft]);
  return {
    phase, version, draft, dispatch, baseline, dirty, validation, validationStatus, conflict, busy, notice, setNotice, restorable: dirty ? null : restorable, generating, readOnly, editable, pending,
    reload: () => load(), save, decide, keepMine, useTheirs, discard, restore, dropRestorable,
  };
}
