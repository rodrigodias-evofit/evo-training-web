'use client';
import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { Field, btnClass, errorClass, primaryClass, selectClass } from '@/features/shared';
import { messages } from '@/lib/messages.pt-BR';
import { ExerciseSearch } from './exercise-search';
import { parseForm, toForm, type FieldName, type Form } from './item-form';
import type { DraftItem, LoadKind } from './types';

const m = messages.weekReview;
const FOCUSABLE = 'button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [href], [tabindex]:not([tabindex="-1"])';
export const editorField = (f: FieldName) => `ed-${f}`;

/**
 * Editor de um item, em tela cheia. O texto digitado fica só neste componente até "Aplicar ao rascunho",
 * então digitar não redesenha a semana. Esc e "Cancelar" pedem confirmação quando há texto mudado.
 */
export function ItemEditor({ item, focusField, onApply, onClose }: { item: DraftItem | null; focusField?: FieldName; onApply: (patch: Partial<DraftItem>, exercise: { id: string; name: string } | null) => void; onClose: () => void }) {
  const [form, setForm] = useState<Form>(() => toForm(item));
  const [initial] = useState(() => JSON.stringify(toForm(item)));
  const [errors, setErrors] = useState<Partial<Record<FieldName, string>>>({});
  const [searching, setSearching] = useState(item === null);
  const [asking, setAsking] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const opener = useRef<Element | null>(null);
  const set = <K extends keyof Form>(k: K, v: Form[K]) => setForm((f) => ({ ...f, [k]: v }));
  const changed = JSON.stringify(form) !== initial;

  useEffect(() => {
    opener.current = document.activeElement;
    const target = focusField ? document.getElementById(editorField(focusField)) : null;
    (target ?? root.current?.querySelector<HTMLElement>(FOCUSABLE))?.focus();
    return () => { if (opener.current instanceof HTMLElement && opener.current.isConnected) opener.current.focus(); };
  }, [focusField]);

  const cancel = () => (changed ? setAsking(true) : onClose());
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape') { e.stopPropagation(); cancel(); return; }
    if (e.key !== 'Tab' || !root.current) return;
    const els = [...root.current.querySelectorAll<HTMLElement>(FOCUSABLE)];
    if (els.length === 0) return;
    const first = els[0]!; const last = els[els.length - 1]!;
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  };
  const apply = () => {
    const { errors: errs, patch } = parseForm(form);
    setErrors(errs);
    const bad = (Object.keys(errs) as FieldName[])[0];
    if (bad) { document.getElementById(editorField(bad))?.focus(); return; }
    onApply(patch, form.exerciseId ? { id: form.exerciseId, name: form.exerciseName } : null);
  };
  const pickLoadKind = (k: LoadKind) => setForm((f) => ({ ...f, loadKind: k, loadValue: k === 'none' ? '' : f.loadValue }));
  const num = (f: 'sets' | 'reps' | 'durationSec' | 'distanceM' | 'calories', label: string) => (
    <Field id={editorField(f)} label={label} inputMode="numeric" value={form[f]} error={errors[f]} onChange={(e) => set(f, e.target.value)} />
  );
  const title = item ? m.editorTitle(item.exerciseName) : m.newExerciseTitle;
  const errorCount = Object.keys(errors).length;
  return (
    <div ref={root} role="dialog" aria-modal="true" aria-label={title} onKeyDown={onKey} className="fixed inset-0 z-50 overflow-y-auto bg-white p-4">
      <div className="mx-auto max-w-xl space-y-4 pb-8">
        <h2 className="text-xl font-semibold">{title}</h2>
        {item?.change?.state === 'pending' && <p role="status" className="rounded border border-blue-800 p-2 text-sm">{m.pendingEdit}</p>}
        {errorCount > 0 && <p role="alert" className={errorClass}>{m.editorFix}</p>}
        <section className="space-y-2">
          {searching ? (
            <>
              <ExerciseSearch inputId={editorField('exercise')} onBack={form.exerciseId ? () => setSearching(false) : undefined}
                onPick={(e) => { setForm((f) => ({ ...f, exerciseId: e.id, exerciseName: e.name })); setSearching(false); setErrors((x) => ({ ...x, exercise: undefined })); }} />
              {errors.exercise && <p role="alert" className={errorClass}>{errors.exercise}</p>}
            </>
          ) : (
            <div className="flex flex-wrap items-center gap-3">
              <p><span className="text-sm font-medium">{m.exercise}: </span>{form.exerciseName}</p>
              <button type="button" id={editorField('exercise')} className={btnClass} onClick={() => setSearching(true)}>{m.swapExercise}</button>
            </div>
          )}
        </section>
        <div className="grid grid-cols-2 gap-3">
          {num('sets', m.sets)}{num('reps', m.reps)}
          {num('durationSec', m.duration)}{num('distanceM', m.distance)}{num('calories', m.caloriesField)}
        </div>
        <label className="flex min-h-11 items-center gap-2"><input type="checkbox" className="size-6" checked={form.perSide} onChange={(e) => set('perSide', e.target.checked)} />{m.perSideField}</label>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label htmlFor={editorField('loadKind')} className="block text-sm font-medium">{m.loadKind}</label>
            <select id={editorField('loadKind')} className={selectClass} value={form.loadKind} aria-invalid={errors.loadKind ? true : undefined} onChange={(e) => pickLoadKind(e.target.value as LoadKind)}>
              <option value="none">{m.loadNone}</option>
              <option value="pct_1rm">{m.loadPctOption}</option>
              <option value="rpe">{m.loadRpeOption}</option>
              {form.loadKind === 'kg' && <option value="kg">{m.loadKgOption}</option>}
            </select>
            {errors.loadKind && <p role="alert" className={errorClass}>{errors.loadKind}</p>}
          </div>
          <Field id={editorField('loadValue')} label={m.loadValue} inputMode="decimal" value={form.loadValue} disabled={form.loadKind === 'none'} error={errors.loadValue}
            hint={form.loadKind === 'pct_1rm' ? m.loadValueHintPct : form.loadKind === 'rpe' ? m.loadValueHintRpe : undefined} onChange={(e) => set('loadValue', e.target.value)} />
        </div>
        <Field id={editorField('rpe')} label={m.rpe} inputMode="decimal" value={form.rpe} error={errors.rpe} hint={m.rpeHint} onChange={(e) => set('rpe', e.target.value)} />
        <div>
          <label htmlFor={editorField('note')} className="block text-sm font-medium">{m.note}</label>
          <textarea id={editorField('note')} rows={2} className="mt-1 block w-full rounded border border-gray-500 px-3 py-2 focus-visible:outline-2 focus-visible:outline-offset-2" value={form.note}
            aria-describedby="ed-note-hint" aria-invalid={errors.note ? true : undefined} onChange={(e) => set('note', e.target.value)} />
          <p id="ed-note-hint" className="mt-1 text-sm">{m.noteHealth} <span aria-live="polite">{m.noteCount(form.note.length)}</span></p>
          {errors.note && <p role="alert" className={errorClass}>{m.noteCount(form.note.length)}</p>}
        </div>
        {asking ? (
          <div role="alertdialog" aria-label={m.cancelAsk} className="space-y-2 rounded border border-gray-500 p-3">
            <p className="font-medium">{m.cancelAsk}</p>
            <div className="flex flex-wrap gap-2">
              <button type="button" className={btnClass} onClick={onClose}>{m.cancelYes}</button>
              <button type="button" autoFocus className={primaryClass} onClick={() => setAsking(false)}>{m.cancelNo}</button>
            </div>
          </div>
        ) : (
          <div className="flex flex-wrap gap-2">
            <button type="button" className={primaryClass} onClick={apply}>{m.apply}</button>
            <button type="button" className={btnClass} onClick={cancel}>{m.cancel}</button>
          </div>
        )}
      </div>
    </div>
  );
}
