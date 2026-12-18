'use client';
import { useState, type FormEvent } from 'react';
import { apiBrowser } from '@/api/browser';
import { Field, attempt, btnClass, errorClass, primaryClass } from '@/features/shared';
import { messages } from '@/lib/messages.pt-BR';
import { cohortErrorText, type Cohort } from './api';
import { AthletePicker } from './athlete-picker';

const m = messages.cohorts;

/** Turma nova: nome e alunos. Nome repetido entre as turmas ativas volta como erro no campo. */
export function CohortForm({ onCreated, onCancel }: { onCreated: (c: Cohort) => void; onCancel: () => void }) {
  const [name, setName] = useState('');
  const [ids, setIds] = useState<string[]>([]);
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [fail, setFail] = useState<{ code: string | null; text: string } | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setTouched(true);
    if (busy || name.trim() === '') return;
    setBusy(true); setFail(null);
    const r = await attempt(() => apiBrowser.POST('/v1/cohorts', { body: { name: name.trim(), athleteIds: ids } }));
    setBusy(false);
    if (r.ok) onCreated(r.data);
    else setFail({ code: r.code, text: cohortErrorText(r) });
  }
  const taken = fail?.code === 'CONFLICT';
  return (
    <form onSubmit={(e) => { void submit(e); }} noValidate aria-labelledby="cohort-new-title" className="max-w-md space-y-4 rounded border border-gray-300 p-4">
      <h2 id="cohort-new-title" className="text-lg font-semibold">{m.newTitle}</h2>
      <Field label={m.name} value={name} maxLength={80} autoComplete="off" required error={taken ? fail?.text : touched && name.trim() === '' ? m.nameRequired : null}
        onChange={(e) => { setName(e.target.value); setFail(null); }} />
      <AthletePicker selected={ids} onChange={(next) => { setIds(next); setFail(null); }} hint={m.membersHint} />
      {fail && !taken && <p role="alert" className={errorClass}>{fail.text}</p>}
      <div className="flex flex-wrap gap-3">
        <button type="submit" className={primaryClass} disabled={busy}>{busy ? m.creating : m.create}</button>
        <button type="button" className={btnClass} disabled={busy} onClick={onCancel}>{m.cancel}</button>
      </div>
    </form>
  );
}
