'use client';
import { useState, type FormEvent } from 'react';
import { apiBrowser } from '@/api/browser';
import type { components } from '@/api/schema';
import { attempt, btnClass, errorClass, errorText, Field, primaryClass, ResponsiveTable, selectClass, useDetail, type Column } from '@/features/shared';
import { messages } from '@/lib/messages.pt-BR';
import { firstDetail, withErrorBody } from './api-details';
import { todayIso, formatDay } from './dates';
import { ExercisePicker, type Picked } from './exercise-picker';
import { NoPermission, SectionState } from './section-state';
import { kgText, parseKg } from './weight';

type Mark = components['schemas']['AthleteMark'];
type Row = Mark & { id: string };
const m = messages.profile.marks;
type Pending = { exerciseId: string; body: { oneRmKg: number; measuredOn: string; source: Mark['source'] }; previousKg: number | null };
type Note = { kind: 'ok' | 'error'; text: string };

const columns: Column<Row>[] = [
  { key: 'exercise', label: m.cols.exercise, cell: (r) => r.exerciseNamePt },
  { key: 'kg', label: m.cols.kg, cell: (r) => m.kgUnit(kgText(r.oneRmKg)) },
  { key: 'date', label: m.cols.date, cell: (r) => formatDay(r.measuredOn) },
  { key: 'source', label: m.cols.source, cell: (r) => m.source[r.source] ?? r.source },
];

function NewMark({ athleteId, onSaved }: { athleteId: string; onSaved: () => void }) {
  const [picked, setPicked] = useState<Picked | null>(null);
  const [kg, setKg] = useState('');
  const [date, setDate] = useState(() => todayIso());
  const [source, setSource] = useState<Mark['source']>('tested');
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<{ exercise?: string; kg?: string; date?: string }>({});
  const [note, setNote] = useState<Note | null>(null);
  const [pending, setPending] = useState<Pending | null>(null);

  async function send(exerciseId: string, body: Pending['body'], confirmUnusual: boolean) {
    setBusy(true); setNote(null);
    const { box, call } = withErrorBody(() => apiBrowser.PUT('/v1/athletes/{athleteId}/marks/{exerciseId}', {
      params: { path: { athleteId, exerciseId } }, body: confirmUnusual ? { ...body, confirmUnusual: true } : body,
    }));
    const r = await attempt(call);
    setBusy(false);
    if (r.ok) { setPending(null); setPicked(null); setKg(''); setDate(todayIso()); setNote({ kind: 'ok', text: m.saved }); onSaved(); return; }
    const detail = firstDetail(box.error);
    if (r.status === 409 && r.code === 'MARK_CONFIRM_REQUIRED') {
      const prev = detail?.previousKg;
      setPending({ exerciseId, body, previousKg: typeof prev === 'number' ? prev : null });
      return;
    }
    setPending(null);
    if (r.status === 422 && r.code === 'MARK_EXERCISE_INVALID') {
      setPicked(null);
      setErrors({ exercise: m.invalid[String(detail?.reason)] ?? m.invalid.not_strength });
    } else if (r.status === 422 && r.code === 'VALIDATION_FAILED') setErrors({ date: m.dateRejected });
    else if (r.status === 400) setErrors({ kg: m.kgRejected });
    else if (r.status === 403) setNote({ kind: 'error', text: m.forbidden });
    else if (r.status === 404) setNote({ kind: 'error', text: m.notFound });
    else setNote({ kind: 'error', text: errorText(r) });
  }

  function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    const value = parseKg(kg);
    const next = { exercise: picked ? undefined : m.pickRequired, kg: value === null ? m.kgFormat : undefined, date: date ? undefined : messages.form.required };
    setErrors(next); setPending(null);
    if (!picked || value === null || !date) return;
    void send(picked.id, { oneRmKg: value, measuredOn: date, source }, false);
  }

  return (
    <form onSubmit={submit} className="space-y-3" aria-label={m.newTitle} noValidate>
      <h3 className="font-semibold">{m.newTitle}</h3>
      <ExercisePicker picked={picked} onPick={(p) => { setPicked(p); setErrors((x) => ({ ...x, exercise: undefined })); setPending(null); }} error={errors.exercise} disabled={busy} />
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label={m.kg} inputMode="decimal" autoComplete="off" value={kg} disabled={busy} error={errors.kg} hint={m.kgHint}
          onChange={(e) => { setKg(e.target.value); setPending(null); }} />
        <Field label={m.date} type="date" max={todayIso()} value={date} disabled={busy} error={errors.date} onChange={(e) => { setDate(e.target.value); setPending(null); }} />
        <div>
          <label htmlFor="mark-source" className="block text-sm font-medium">{m.origin}</label>
          <select id="mark-source" className={selectClass} value={source} disabled={busy} onChange={(e) => setSource(e.target.value as Mark['source'])}>
            {Object.entries(m.source).map(([v, t]) => <option key={v} value={v}>{t}</option>)}
          </select>
        </div>
      </div>
      {pending && (
        <div role="alert" className="space-y-2 rounded border border-gray-500 p-3">
          <p className="font-medium">{m.unusual}</p>
          <p className="text-sm">{m.unusualValues(kgText(pending.body.oneRmKg), pending.previousKg === null ? null : kgText(pending.previousKg))}</p>
          <div className="flex flex-wrap gap-2">
            <button type="button" className={primaryClass} disabled={busy} onClick={() => { void send(pending.exerciseId, pending.body, true); }}>{m.confirm}</button>
            <button type="button" className={btnClass} disabled={busy} onClick={() => setPending(null)}>{m.cancel}</button>
          </div>
        </div>
      )}
      <button type="submit" className={primaryClass} disabled={busy}>{busy ? m.saving : m.save}</button>
      {note && <p role={note.kind === 'ok' ? 'status' : 'alert'} className={note.kind === 'ok' ? 'text-sm' : errorClass}>{note.text}</p>}
    </form>
  );
}

function Loaded({ athleteId }: { athleteId: string }) {
  const detail = useDetail(() => apiBrowser.GET('/v1/athletes/{athleteId}/marks', { params: { path: { athleteId } } }));
  const { state } = detail;
  const rows: Row[] = state.status === 'ready' ? state.data.marks.map((x) => ({ ...x, id: x.exerciseId })) : [];
  return (
    <div className="space-y-4">
      {state.status !== 'ready'
        ? <SectionState status={state.status} slow={detail.slow} onRetry={() => { void detail.reload(); }} />
        : rows.length === 0 ? <p role="status">{m.empty}</p> : <ResponsiveTable label={m.list} rows={rows} columns={columns} />}
      {state.status === 'ready' && <NewMark athleteId={athleteId} onSaved={() => { void detail.reload(true); }} />}
    </div>
  );
}

/** Seção "Marcas de 1RM". Administrador não tem acesso (a API também recusa). */
export function MarksSection({ athleteId, allowed }: { athleteId: string; allowed: boolean }) {
  return (
    <section aria-labelledby="profile-marks" className="space-y-3">
      <h2 id="profile-marks" className="text-lg font-semibold">{m.title}</h2>
      {allowed ? <Loaded athleteId={athleteId} /> : <NoPermission />}
    </section>
  );
}
