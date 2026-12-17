'use client';
import { useId, useState, type FormEvent } from 'react';
import { apiBrowser } from '@/api/browser';
import type { components } from '@/api/schema';
import { attempt, errorClass, errorText, Field, primaryClass, selectClass, useDetail } from '@/features/shared';
import { messages } from '@/lib/messages.pt-BR';
import { SectionState } from './section-state';

type Profile = components['schemas']['AthleteProfile'];
type Code = components['schemas']['CatalogCodeName'];
const m = messages.profile.sheet;
type Form = { goal: string; level: string; days: string; minutes: string; equipment: string[] };

const toForm = (p: Profile): Form => ({ goal: p.goal ?? '', level: p.level ?? '', days: p.daysPerWeek === null ? '' : String(p.daysPerWeek), minutes: p.minutesPerSession === null ? '' : String(p.minutesPerSession), equipment: [...p.equipment] });
const same = (a: Profile, b: Profile) => a.goal === b.goal && a.level === b.level && a.daysPerWeek === b.daysPerWeek && a.minutesPerSession === b.minutesPerSession
  && [...a.equipment].sort().join(',') === [...b.equipment].sort().join(',');
const intIn = (text: string, min: number, max: number): number | null | 'bad' => {
  if (text.trim() === '') return null;
  return /^\d+$/.test(text.trim()) && Number(text) >= min && Number(text) <= max ? Number(text) : 'bad';
};

function Choice({ label, value, onChange, options, disabled }: { label: string; value: string; onChange: (v: string) => void; options: [string, string][]; disabled: boolean }) {
  const id = useId();
  return (
    <div>
      <label htmlFor={id} className="block text-sm font-medium">{label}</label>
      <select id={id} className={selectClass} value={value} disabled={disabled} onChange={(e) => onChange(e.target.value)}>
        <option value="">{m.choose}</option>
        {options.map(([v, t]) => <option key={v} value={v}>{t}</option>)}
      </select>
    </div>
  );
}

/** Resumo em texto dos valores que a API tem agora (usado quando outro treinador alterou a ficha). */
const summarize = (p: Profile, names: Record<string, string>) => m.current(
  p.goal ? m.goalValue[p.goal] ?? p.goal : m.none, p.level ? m.levelValue[p.level] ?? p.level : m.none,
  p.daysPerWeek === null ? m.none : String(p.daysPerWeek), p.minutesPerSession === null ? m.none : String(p.minutesPerSession),
  p.equipment.length ? p.equipment.map((c) => names[c] ?? c).join(', ') : m.noEquipment);

function Editor({ initial, canEdit, athleteId, equipment, equipmentFailed }: { initial: Profile; canEdit: boolean; athleteId: string; equipment: Code[]; equipmentFailed: boolean }) {
  const [base, setBase] = useState(initial); // o que a API tinha quando a tela foi aberta ou salva
  const [form, setForm] = useState(() => toForm(initial));
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<{ days?: string; minutes?: string }>({});
  const [note, setNote] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const [other, setOther] = useState<Profile | null>(null);
  const names = Object.fromEntries(equipment.map((e) => [e.code, e.namePt]));
  const codes = [...equipment.map((e) => e.code), ...form.equipment.filter((c) => !names[c])]; // código que a lista não conhece continua visível
  const set = (patch: Partial<Form>) => { setForm((f) => ({ ...f, ...patch })); setNote(null); };

  async function save(e: FormEvent) {
    e.preventDefault();
    if (busy || !canEdit) return;
    const days = intIn(form.days, 1, 7);
    const minutes = intIn(form.minutes, 20, 180);
    const next = { days: days === 'bad' ? m.daysRange : undefined, minutes: minutes === 'bad' ? m.minutesRange : undefined };
    setErrors(next);
    if (days === 'bad' || minutes === 'bad') return;
    setBusy(true); setNote(null); setOther(null);
    // Dois treinadores: se a ficha mudou depois que esta tela abriu, nada é gravado e os valores do outro aparecem ao lado dos seus.
    const current = await attempt(() => apiBrowser.GET('/v1/athletes/{athleteId}/profile', { params: { path: { athleteId } } }));
    if (!current.ok) { // sem saber o valor atual, gravar poderia apagar o trabalho do outro treinador
      setNote({ kind: 'error', text: current.status === 403 ? m.forbidden : current.status === 404 ? m.notFound : errorText(current) }); setBusy(false);
      return;
    }
    if (!same(current.data, base)) {
      setBase(current.data); setOther(current.data); setBusy(false);
      return;
    }
    const r = await attempt(() => apiBrowser.PUT('/v1/athletes/{athleteId}/profile', {
      params: { path: { athleteId } },
      body: { goal: (form.goal || null) as Profile['goal'], level: (form.level || null) as Profile['level'], daysPerWeek: days, minutesPerSession: minutes, equipment: form.equipment },
    }));
    if (r.ok) { setBase(r.data); setForm(toForm(r.data)); setNote({ kind: 'ok', text: m.saved }); }
    else if (r.status === 400 || r.status === 422) setNote({ kind: 'error', text: m.rejected });
    else if (r.status === 403) setNote({ kind: 'error', text: m.forbidden });
    else if (r.status === 404) setNote({ kind: 'error', text: m.notFound });
    else setNote({ kind: 'error', text: errorText(r) });
    setBusy(false);
  }

  const missing = base.missing.map((k) => m.missing[k] ?? k).join(', ');
  const off = !canEdit || busy;
  return (
    <form onSubmit={(e) => { void save(e); }} className="space-y-4" aria-label={m.title} noValidate>
      {!base.complete && <p role="status" className="rounded border border-gray-500 p-3 font-medium">{m.incomplete(missing)}</p>}
      {!canEdit && <p className="text-sm">{m.readOnly}</p>}
      <div className="grid gap-3 sm:grid-cols-2">
        <Choice label={m.goal} value={form.goal} disabled={off} onChange={(v) => set({ goal: v })} options={Object.entries(m.goalValue)} />
        <Choice label={m.level} value={form.level} disabled={off} onChange={(v) => set({ level: v })} options={Object.entries(m.levelValue)} />
        <Field label={m.days} type="number" inputMode="numeric" min={1} max={7} step={1} value={form.days} disabled={off} error={errors.days} onChange={(e) => set({ days: e.target.value })} />
        <Field label={m.minutes} type="number" inputMode="numeric" min={20} max={180} step={1} value={form.minutes} disabled={off} error={errors.minutes} onChange={(e) => set({ minutes: e.target.value })} />
      </div>
      <fieldset className="min-w-0 space-y-2" disabled={off}>
        <legend className="text-sm font-medium">{m.equipment}</legend>
        <p className="text-sm">{m.equipmentHint}</p>
        {equipmentFailed ? <p role="alert" className={errorClass}>{m.equipmentError}</p> : null}
        <div className="grid gap-1 sm:grid-cols-2">
          {codes.map((c) => (
            <label key={c} className="flex min-h-11 items-center gap-2">
              <input type="checkbox" className="size-5" checked={form.equipment.includes(c)}
                onChange={(e) => set({ equipment: e.target.checked ? [...form.equipment, c] : form.equipment.filter((x) => x !== c) })} />
              <span className="min-w-0 break-words">{names[c] ?? c}</span>
            </label>
          ))}
        </div>
      </fieldset>
      {other && (
        <div role="alert" className="space-y-1 rounded border border-gray-500 p-3 text-sm">
          <p className="font-medium">{m.changedByOther}</p>
          <p>{summarize(other, names)}</p>
          <p>{m.changedHelp}</p>
        </div>
      )}
      {canEdit && <button type="submit" className={primaryClass} disabled={busy}>{busy ? messages.form.saving : m.save}</button>}
      {note && <p role={note.kind === 'ok' ? 'status' : 'alert'} className={note.kind === 'ok' ? 'text-sm' : errorClass}>{note.text}</p>}
    </form>
  );
}

/** Seção "Ficha": objetivo, nível, dias, minutos e equipamento. Administrador só vê. */
export function ProfileSection({ athleteId, canEdit, equipment, equipmentFailed }: { athleteId: string; canEdit: boolean; equipment: Code[]; equipmentFailed: boolean }) {
  const detail = useDetail(() => apiBrowser.GET('/v1/athletes/{athleteId}/profile', { params: { path: { athleteId } } }));
  const { state } = detail;
  return (
    <section aria-labelledby="profile-sheet" className="space-y-3">
      <h2 id="profile-sheet" className="text-lg font-semibold">{m.title}</h2>
      {state.status === 'ready'
        ? <Editor initial={state.data} canEdit={canEdit} athleteId={athleteId} equipment={equipment} equipmentFailed={equipmentFailed} />
        : <SectionState status={state.status} slow={detail.slow} onRetry={() => { void detail.reload(); }} />}
    </section>
  );
}
