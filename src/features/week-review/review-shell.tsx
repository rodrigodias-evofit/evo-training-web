'use client';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { apiBrowser } from '@/api/browser';
import { StateEmpty, StateError, StateForbidden, StateLoading, StateOffline } from '@/components/states';
import { useSlowLoading } from '@/components/states/use-slow-loading';
import { SessionRevoked } from '@/features/auth';
import { useDetail } from '@/features/shared';
import { formatDate } from '@/lib/format';
import { messages } from '@/lib/messages.pt-BR';
import { CategoryFilter } from './category-filter';
import { ConflictPanel } from './conflict-panel';
import { DayPanel } from './day-panel';
import { DayTabs } from './day-tabs';
import { draftAsText, findItem, newItem, summarizeDifference } from './draft';
import { focusFor } from './focus';
import { useDiff, useWeekReview } from './hooks';
import { ItemEditor } from './item-editor';
import type { FieldName } from './item-form';
import { LeavePrompt, useLeaveGuard } from './leave-guard';
import { Legend } from './legend';
import { PendingChanges } from './pending-changes';
import { SaveBar, StatusBanners } from './review-banners';
import { ViolationsPanel } from './violations-panel';
import { WarningsPanel } from './warnings-panel';
import type { Category, DraftItem, Violation } from './types';

const m = messages.weekReview;
type Editing = { mode: 'edit'; itemKey: string; field?: FieldName } | { mode: 'add'; blockKey: string; index: number };
const ALL_DAYS = [1, 2, 3, 4, 5, 6, 7];

/** A revisão da semana, dia a dia. Carrega tudo sozinha a partir do id da versão. */
export function ReviewShell({ versionId }: { versionId: string }) {
  const r = useWeekReview(versionId);
  const slow = useSlowLoading(r.phase === 'loading');
  if (r.phase === 'loading') return <StateLoading slow={slow} onRetry={r.reload} />;
  if (r.phase === 'offline') return <StateOffline />;
  if (r.phase === 'forbidden') return <StateForbidden />;
  if (r.phase === 'revoked') return <SessionRevoked />;
  if (r.phase === 'notFound') return <StateEmpty title={m.notFound} description={m.notFoundHelp} />;
  if (r.phase === 'error' || !r.version) return <StateError onRetry={r.reload} />;
  return <Review versionId={versionId} r={r} />;
}

function Review({ versionId, r }: { versionId: string; r: ReturnType<typeof useWeekReview> }) {
  const version = r.version!;
  const meta = useDetail(() => apiBrowser.GET('/v1/catalog/meta'));
  // A primeira versão em branco não herdou os exercícios da semana anterior.
  // A comparação com a publicação anterior continua disponível na aprovação.
  const fromScratch = !r.readOnly && version.versionNo === 1 && (version.startedFrom === 'empty' || version.generation?.status === 'failed');
  const diff = useDiff(versionId, version.revision, !r.generating && !fromScratch);
  const [active, setActive] = useState<number | null>(null);
  const [filter, setFilter] = useState<ReadonlySet<Category>>(new Set());
  const [editing, setEditing] = useState<Editing | null>(null);
  const [focusReq, setFocusReq] = useState<{ id: string; n: number } | null>(null);
  const nonce = useRef(0);
  const guard = useLeaveGuard(r.dirty);

  const days = useMemo(() => r.draft.map((d) => d.dayIndex), [r.draft]);
  const day = r.draft.find((d) => d.dayIndex === active) ?? r.draft[0] ?? null;
  const categories = useMemo(() => new Map((diff.data?.items ?? []).flatMap((i) => (i.itemId ? [[i.itemId, i.category] as const] : []))), [diff.data]);
  const removed = useMemo(() => (diff.data?.items ?? []).filter((i) => i.category === 'removed' && i.dayIndex === day?.dayIndex), [diff.data, day?.dayIndex]);
  const metaData = meta.state.status === 'ready' ? meta.state.data : null;
  const equipmentNames = useMemo(() => new Map(metaData?.equipment.map((e) => [e.code, e.namePt])), [metaData]);
  const canDecide = r.editable && !r.dirty;
  const myText = useMemo(() => (r.conflict ? draftAsText(r.draft) : ''), [r.conflict, r.draft]);
  const conflictChanges = useMemo(() => (r.conflict ? summarizeDifference(r.baseline, r.conflict.theirsDraft) : []), [r.conflict, r.baseline]);

  useEffect(() => { // depois de trocar de aba ou fechar o editor, leva o foco ao item pedido
    if (!focusReq || editing) return;
    const el = document.getElementById(focusReq.id);
    el?.scrollIntoView?.({ block: 'center' });
    el?.focus();
  }, [focusReq, editing, active]);

  const goToViolation = useCallback((v: Violation) => {
    const f = v.itemId ? findItem(r.draft, v.itemId) : null;
    if (!f) return;
    setActive(f.day.dayIndex);
    const field = focusFor(v);
    if (field && field !== 'pending' && r.editable) { setEditing({ mode: 'edit', itemKey: f.item.key, field }); return; }
    setFocusReq({ id: field === 'pending' ? `item-${f.item.key}-confirm` : `item-${f.item.key}`, n: (nonce.current += 1) });
  }, [r.draft, r.editable]);
  const goToKey = useCallback((itemKey: string) => {
    const f = findItem(r.draft, itemKey);
    if (!f) return;
    setActive(f.day.dayIndex);
    setFocusReq({ id: `item-${itemKey}-confirm`, n: (nonce.current += 1) });
  }, [r.draft]);
  const canGo = useCallback((v: Violation) => v.itemId !== null && findItem(r.draft, v.itemId) !== null, [r.draft]);
  const onEdit = useCallback((itemKey: string) => setEditing({ mode: 'edit', itemKey }), []);
  const onAddItem = useCallback((blockKey: string) => {
    setFilter((prev) => prev.size ? new Set() : prev);
    setEditing({ mode: 'add', blockKey, index: 0 });
  }, []);

  const applyEditor = (patch: Partial<DraftItem>, exercise: { id: string; name: string } | null, another: boolean) => {
    if (editing?.mode === 'edit') r.dispatch({ type: 'item', itemKey: editing.itemKey, patch });
    else if (editing?.mode === 'add' && exercise) {
      const item = { ...newItem(exercise), ...patch };
      r.dispatch({ type: 'addItem', blockKey: editing.blockKey, item });
      setFocusReq({ id: `item-${item.key}`, n: (nonce.current += 1) });
    }
    setEditing(another && editing?.mode === 'add' ? { ...editing, index: editing.index + 1 } : null);
  };
  const editedItem = editing?.mode === 'edit' ? findItem(r.draft, editing.itemKey)?.item ?? null : null;
  const stale = r.dirty;
  const missing = ALL_DAYS.filter((n) => !days.includes(n));

  return (
    <div className="space-y-4">
      <header className={fromScratch ? 'sr-only' : 'space-y-1'}>
        <h2>{m.title}</h2>
        <p className="text-sm">
          {m.weekOf(formatDate(`${version.startDate}T12:00:00Z`))} · {m.versionNo(version.versionNo)} · {m.state[version.state]} · {m.revisionNo(version.revision)}
        </p>
      </header>
      <StatusBanners version={version} generating={r.generating} notice={r.notice?.kind === 'saved' ? null : r.notice} restorable={r.restorable} onRestore={r.restore} onDrop={r.dropRestorable} />
      {guard.asking && <LeavePrompt logout={guard.logout} onStay={guard.stay} onLeave={guard.leave} />}
      {r.conflict && <ConflictPanel changes={conflictChanges} theirState={r.conflict.theirs.state} myText={myText} onKeep={r.keepMine} onTheirs={r.useTheirs}
        canKeep={r.conflict.theirs.state === 'draft' || r.conflict.theirs.state === 'in_review'} />}
      {!r.readOnly && !r.generating && (!fromScratch || r.pending.length > 0) && (
        <PendingChanges pending={r.pending} locked={!canDecide} busy={r.busy !== null} lockedReason={r.dirty ? m.pendingLocked : null} onDecide={r.decide} onGo={goToKey} />
      )}
      {r.validation ? (
        <>
          {(!fromScratch || r.validation.errors.length > 0) && <ViolationsPanel athleteId={version.athleteId} equipmentNames={equipmentNames} errors={r.validation.errors} stale={stale} canGo={canGo} onGo={goToViolation} />}
          {(!fromScratch || r.validation.warnings.length > 0) && <WarningsPanel warnings={r.validation.warnings} stale={stale} canGo={canGo} onGo={goToViolation} />}
        </>
      ) : r.validationStatus === 'error' ? (
        <p role="alert" className="text-sm">{m.validationError} <button type="button" className="min-h-11 underline focus-visible:outline-2" onClick={r.retryValidation}>{messages.state.retry}</button></p>
      ) : <p role="status" className="text-sm">{m.validationLoading}</p>}

      {!fromScratch && (days.length > 0 || !r.editable) && <section aria-label={m.filter} className="space-y-2">
        {diff.status === 'error' || diff.status === 'offline' ? (
          <p role="alert" className="text-sm">{m.diffError} <button type="button" className="min-h-11 underline focus-visible:outline-2" onClick={diff.retry}>{messages.state.retry}</button></p>
        ) : diff.data ? (
          <p className="text-sm">{diff.data.baseKind === 'previous_week' ? m.baseKind.previous_week(diff.data.previousStartDate ? formatDate(`${diff.data.previousStartDate}T12:00:00Z`) : '') : diff.data.baseKind === 'previous_version' ? m.baseKind.previous_version() : m.baseKind.none()}</p>
        ) : <p role="status" className="text-sm">{m.diffLoading}</p>}
        <CategoryFilter counts={diff.data?.counts ?? null} selected={filter} onChange={setFilter} />
        <Legend />
        {diff.data && (
          <details className="gg-card p-4">
            <summary className="min-h-11 cursor-pointer py-2 font-medium focus-visible:outline-2 focus-visible:outline-offset-2">{m.summary}</summary>
            <p className="whitespace-pre-line text-sm">{diff.data.summaryText}</p>
          </details>
        )}
      </section>}

      {days.length > 0 && day ? (
        <>
          <DayTabs days={days} rows={r.validation?.rowsPerDay ?? []} active={day.dayIndex} onSelect={setActive} />
          {stale && r.validation && r.validation.rowsPerDay.length > 0 && <p className="text-sm">{m.rowsStale}</p>}
          <DayPanel key={day.dayIndex} day={day} meta={metaData} categories={categories} filter={filter} removed={removed} readOnly={!r.editable} canDecide={canDecide}
            onEdit={onEdit} onAddItem={onAddItem} onDecide={r.decide} dispatch={r.dispatch} />
        </>
      ) : <p className="text-sm">{r.editable ? m.startPlan : m.dayEmpty}</p>}
      {r.editable && missing.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {missing.map((n) => (
            <button key={n} type="button" className="gg-secondary" aria-label={m.addDay(n)}
              onClick={() => {
                r.dispatch({ type: 'addDay', dayIndex: n });
                setActive(n);
                setFocusReq({ id: `day-heading-${n}`, n: (nonce.current += 1) });
              }}>
              <span aria-hidden="true">+</span>{m.dayTab(n)}
            </button>
          ))}
        </div>
      )}
      <SaveBar versionId={versionId} savedMessage={r.notice?.kind === 'saved' ? r.notice.text : undefined} validation={r.validation} validationReady={r.validationStatus === 'ready'} dirty={r.dirty} busy={r.busy !== null} generating={r.generating}
        readOnly={r.readOnly} onSave={r.save} onDiscard={r.discard} />
      {editing && (editing.mode === 'add' || editedItem) && (
        <ItemEditor key={editing.mode === 'edit' ? editing.itemKey : `add-${editing.blockKey}`}
          athleteId={version.athleteId} equipmentNames={equipmentNames} addedCount={editing.mode === 'add' ? editing.index : 0}
          item={editedItem} focusField={editing.mode === 'edit' ? editing.field : undefined}
          onApply={applyEditor} onClose={() => setEditing(null)} />
      )}
    </div>
  );
}
