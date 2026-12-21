'use client';
import { Timer } from 'lucide-react';
import { useState } from 'react';
import { apiBrowser } from '@/api/browser';
import { Field, btnClass, errorClass, selectClass, useDetail } from '@/features/shared';
import { messages } from '@/lib/messages.pt-BR';
import { EditorDialog } from './editor-dialog';
import { ExerciseSearch, missingEquipment } from './exercise-search';
import { parseForm, toForm, type FieldName, type Form } from './item-form';
import type { DraftItem, LoadKind } from './types';

const m = messages.weekReview;
export const editorField = (f: FieldName) => `ed-${f}`;

interface ItemProps {
  item: DraftItem | null;
  focusField?: FieldName;
  addedCount: number;
  equipmentNames: ReadonlyMap<string, string>;
  onApply: (patch: Partial<DraftItem>, exercise: { id: string; name: string } | null, another: boolean) => void;
  onClose: () => void;
}

// Ao adicionar vários exercícios, reaproveite a ficha e reinicie somente o formulário.
export function ItemEditor({ athleteId, ...props }: ItemProps & { athleteId: string }) {
  const profile = useDetail(() => apiBrowser.GET('/v1/athletes/{athleteId}/profile', { params: { path: { athleteId } } }));
  const available = profile.state.status === 'ready' ? profile.state.data.equipment : null;
  return <ItemForm key={props.addedCount} {...props} available={available} />;
}

function ItemForm({ item, focusField, addedCount, equipmentNames, available, onApply, onClose }: ItemProps & { available: string[] | null }) {
  const [required, setRequired] = useState<string[]>([]);
  const missing = missingEquipment(required, available, equipmentNames);
  const [form, setForm] = useState<Form>(() => toForm(item));
  const [initial] = useState(() => JSON.stringify(toForm(item)));
  const [errors, setErrors] = useState<Partial<Record<FieldName, string>>>({});
  const [searching, setSearching] = useState(item === null);
  const set = <K extends keyof Form>(k: K, v: Form[K]) => setForm((f) => ({ ...f, [k]: v }));
  const changed = JSON.stringify(form) !== initial;

  const betweenItems = addedCount > 0 && !changed;
  const apply = (another: boolean) => {
    const { errors: errs, patch } = parseForm(form);
    setErrors(errs);
    const bad = (Object.keys(errs) as FieldName[])[0];
    if (bad) { document.getElementById(editorField(bad))?.focus(); return; }
    onApply(patch, form.exerciseId ? { id: form.exerciseId, name: form.exerciseName } : null, another);
  };
  const pickLoadKind = (k: LoadKind) => setForm((f) => ({ ...f, loadKind: k, loadValue: k === 'none' ? '' : f.loadValue }));
  const num = (f: 'sets' | 'reps' | 'durationSec' | 'distanceM' | 'calories', label: string) => (
    <Field id={editorField(f)} label={label} inputMode="numeric" value={form[f]} error={errors[f]} onChange={(e) => set(f, e.target.value)} />
  );
  const title = item ? m.editorTitle(item.exerciseName) : m.newExerciseTitle;
  const hasErrors = Object.values(errors).some(Boolean);
  return (
    <EditorDialog title={title} changed={changed} focusId={focusField && editorField(focusField)}
      applyLabel={betweenItems ? null : item ? m.apply : m.finishItem}
      closeLabel={betweenItems ? m.backToWorkout : m.cancel}
      cancelAsk={addedCount > 0 ? m.discardCurrent : m.cancelAsk}
      onApply={() => apply(false)} onApplyAnother={item || betweenItems ? undefined : () => apply(true)} onClose={onClose}>
      {addedCount > 0 && <p role="status" className="text-sm font-medium text-gg-green">{m.addedToDraft(addedCount)}</p>}
      {!item && <p className="text-sm">{m.finishHelp}</p>}
      {item?.change?.state === 'pending' && <p role="status" className="gg-info p-2 text-sm">{m.pendingEdit}</p>}
      {hasErrors && <p role="alert" className={errorClass}>{m.editorFix}</p>}
      <section className="space-y-2">
        {searching ? (
          <>
            <ExerciseSearch available={available} equipmentNames={equipmentNames} inputId={editorField('exercise')} onBack={form.exerciseId ? () => setSearching(false) : undefined}
              onPick={(e) => {
                setRequired(e.equipment);
                setForm((f) => ({ ...f, exerciseId: e.id, exerciseName: e.name }));
                setSearching(false);
                setErrors((x) => ({ ...x, exercise: undefined }));
              }} />
            {errors.exercise && <p role="alert" className={errorClass}>{errors.exercise}</p>}
          </>
        ) : (
          <div className="flex flex-wrap items-center gap-3">
            <p><span className="text-sm font-medium">{m.exercise}: </span>{form.exerciseName}</p>
            <button type="button" id={editorField('exercise')} className={btnClass} onClick={() => setSearching(true)}>{m.swapExercise}</button>
          </div>
        )}
        {!searching && missing.length > 0 && (
          <p role="status" className="gg-warning p-3 text-sm">{m.missingEquipment(missing.join(', '))} {m.equipmentHelp}</p>
        )}
      </section>
      <div className="grid grid-cols-2 gap-3">
        {num('sets', m.sets)}{num('reps', m.reps)}
        {num('distanceM', m.distance)}{num('calories', m.caloriesField)}
      </div>
      <div className="gg-card space-y-3 p-4">
        <h3 className="flex items-center gap-2"><Timer aria-hidden size={20} />{m.timer}</h3>
        <div className="grid gap-3 sm:grid-cols-2">
          {num('durationSec', m.duration)}
          <Field id={editorField('restSec')} label={m.restLabel} inputMode="numeric" placeholder="60"
            value={form.restSec} error={errors.restSec} onChange={(e) => set('restSec', e.target.value)} />
        </div>
        <div className="flex flex-wrap gap-2" role="group" aria-label={m.restLabel}>
          {[30, 60, 90, 120].map((seconds) => (
            <button key={seconds} type="button" className="gg-filter px-3" aria-pressed={form.restSec === String(seconds)}
              onClick={() => set('restSec', String(seconds))}>{m.seconds(seconds)}</button>
          ))}
        </div>
        <p className="text-sm text-gg-muted">{m.restHint}</p>
      </div>
      <label className="flex min-h-11 items-center gap-2"><input type="checkbox" className="size-6" checked={form.perSide} onChange={(e) => set('perSide', e.target.checked)} />{m.perSideField}</label>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label htmlFor={editorField('loadKind')} className="block">{m.loadKind}</label>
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
        <label htmlFor={editorField('note')} className="block">{m.note}</label>
        <textarea id={editorField('note')} rows={2} className="mt-1 gg-field" value={form.note}
          aria-describedby="ed-note-hint" aria-invalid={errors.note ? true : undefined} onChange={(e) => set('note', e.target.value)} />
        <p id="ed-note-hint" className="mt-1 text-sm">{m.noteHealth} <span aria-live="polite">{m.noteCount(form.note.length)}</span></p>
        {errors.note && <p role="alert" className={errorClass}>{m.noteCount(form.note.length)}</p>}
      </div>
    </EditorDialog>
  );
}
