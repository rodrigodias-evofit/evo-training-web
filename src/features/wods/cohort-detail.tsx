'use client';
import { useState, type FormEvent } from 'react';
import { StateEmpty, StateError, StateForbidden, StateLoading, StateOffline } from '@/components/states';
import { apiBrowser } from '@/api/browser';
import { SessionRevoked, nav } from '@/features/auth';
import { Field, attempt, btnClass, errorClass, primaryClass, useDetail, type Detail } from '@/features/shared';
import { messages } from '@/lib/messages.pt-BR';
import { cohortErrorText, isUuid, loadCohortRaw, paths, type Cohort } from './api';
import { AthletePicker } from './athlete-picker';

const m = messages.cohorts;
const linkClass = 'inline-flex min-h-11 items-center underline focus-visible:outline-2 focus-visible:outline-offset-2';
function Rename({ cohort, onSaved }: { cohort: Cohort; onSaved: (c: Cohort) => void }) {
  const [name, setName] = useState(cohort.name);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  async function submit(e: FormEvent) {
    e.preventDefault();
    setNote(null); setError(null);
    if (name.trim() === '') return setError(m.nameRequired);
    if (name.trim() === cohort.name) return setNote(m.nothingToSave);
    setBusy(true);
    const r = await attempt(() => apiBrowser.PATCH('/v1/cohorts/{cohortId}', { params: { path: { cohortId: cohort.id } }, body: { name: name.trim() } }));
    setBusy(false);
    if (r.ok) { onSaved(r.data); setName(r.data.name); setNote(m.nameSaved); } else setError(cohortErrorText(r));
  }
  return (
    <form onSubmit={(e) => { void submit(e); }} noValidate className="max-w-md space-y-3">
      <Field label={m.rename} value={name} maxLength={80} autoComplete="off" error={error} onChange={(e) => { setName(e.target.value); setError(null); setNote(null); }} />
      <button type="submit" className={btnClass} disabled={busy}>{busy ? messages.form.saving : m.saveName}</button>
      {note && <p role="status" className="text-sm font-medium">{note}</p>}
    </form>
  );
}

function Members({ cohort, onSaved }: { cohort: Cohort; onSaved: (c: Cohort) => void }) {
  const [ids, setIds] = useState(() => cohort.members.map((x) => x.athleteId));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  async function save() {
    setBusy(true); setError(null); setNote(null);
    const r = await attempt(() => apiBrowser.PUT('/v1/cohorts/{cohortId}/members', { params: { path: { cohortId: cohort.id } }, body: { athleteIds: ids } }));
    setBusy(false);
    if (r.ok) { onSaved(r.data); setIds(r.data.members.map((x) => x.athleteId)); setNote(m.membersSaved); } else setError(cohortErrorText(r));
  }
  return (
    <div className="max-w-md space-y-3">
      <AthletePicker selected={ids} onChange={(next) => { setIds(next); setNote(null); }} extra={cohort.members} hint={m.editMembersHint} />
      {error && <p role="alert" className={errorClass}>{error}</p>}
      <button type="button" className={btnClass} disabled={busy} onClick={() => { void save(); }}>{busy ? messages.form.saving : m.saveMembers}</button>
      {note && <p role="status" className="text-sm font-medium">{note}</p>}
    </div>
  );
}

/** Arquivar não tem volta: a confirmação diz o efeito antes de enviar. */
function Archive({ cohort }: { cohort: Cohort }) {
  const [ask, setAsk] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function confirm() {
    setBusy(true); setError(null);
    const r = await attempt(() => apiBrowser.DELETE('/v1/cohorts/{cohortId}', { params: { path: { cohortId: cohort.id } } }), undefined);
    if (r.ok) { nav.goTo(paths.cohorts); return; }
    setBusy(false);
    setError(cohortErrorText(r));
  }
  if (!ask) return <button type="button" className={btnClass} onClick={() => setAsk(true)}>{m.archive}</button>;
  return (
    <div role="alertdialog" aria-label={m.archive} className="space-y-3 rounded border border-gray-500 p-3">
      <p>{m.archiveAsk(cohort.name)}</p>
      {error && <p role="alert" className={errorClass}>{error}</p>}
      <div className="flex flex-wrap gap-3">
        <button type="button" className={primaryClass} disabled={busy} onClick={() => { void confirm(); }}>{m.archiveYes}</button>
        <button type="button" className={btnClass} disabled={busy} onClick={() => setAsk(false)}>{m.cancel}</button>
      </div>
    </div>
  );
}

function Body({ cohort, canEdit, onChange }: { cohort: Cohort; canEdit: boolean; onChange: (c: Cohort) => void }) {
  const others = cohort.memberCount - cohort.members.length;
  const editable = canEdit && !cohort.archivedAt;
  return (
    <div className="space-y-6">
      <p><a href={paths.cohorts} className={linkClass}>{m.back}</a></p>
      <h1 className="break-words text-2xl font-semibold">{cohort.name}{cohort.archivedAt && <span className="ml-2 text-base font-normal">({m.archivedTag})</span>}</h1>
      <p>{m.countLine(cohort.memberCount)}</p>
      <section aria-labelledby="cohort-members" className="space-y-2">
        <h2 id="cohort-members" className="text-lg font-semibold">{m.visibleMembers}</h2>
        {cohort.members.length === 0 ? <p>{m.noVisibleMembers}</p> : <ul className="space-y-1">{cohort.members.map((x) => <li key={x.athleteId} className="break-words">{x.name}</li>)}</ul>}
        {others > 0 && <p role="note" className="font-medium">{m.othersLine(others)}</p>}
      </section>
      {editable && (
        <>
          <Rename cohort={cohort} onSaved={onChange} />
          <section aria-labelledby="cohort-edit-members" className="space-y-2">
            <h2 id="cohort-edit-members" className="text-lg font-semibold">{m.editMembers}</h2>
            <Members cohort={cohort} onSaved={onChange} />
          </section>
          <Archive cohort={cohort} />
        </>
      )}
    </div>
  );
}

/** Uma turma, com os estados de tela. A turma carregada fica: voltar a ter internet recarrega, mas não apaga o que a pessoa está editando. */
function Loaded({ id, canEdit }: { id: string; canEdit: boolean }) {
  const c = useDetail(() => loadCohortRaw(id));
  const [kept, setKept] = useState<Cohort | null>(null);
  if (c.state.status === 'ready' && kept === null) setKept(c.state.data);
  const state: Detail<Cohort> = kept ? { status: 'ready', data: kept } : c.state;
  switch (state.status) {
    case 'loading': return <StateLoading slow={c.slow} onRetry={() => { void c.reload(); }} />;
    case 'offline': return <StateOffline />;
    case 'forbidden': return <StateForbidden />;
    case 'revoked': return <SessionRevoked />;
    case 'error': return <StateError onRetry={() => { void c.reload(); }} />;
    case 'notFound': return <div className="space-y-2"><StateEmpty title={m.notFound} /><div className="text-center"><a href={paths.cohorts} className={linkClass}>{m.back}</a></div></div>;
    default: return <Body cohort={state.data} canEdit={canEdit} onChange={setKept} />;
  }
}

export function CohortDetail({ id, canEdit }: { id: string; canEdit: boolean }) {
  return isUuid(id) ? <Loaded id={id} canEdit={canEdit} /> : <StateEmpty title={m.notFound} />;
}
