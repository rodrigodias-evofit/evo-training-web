'use client';
import { useId, useState, type FormEvent } from 'react';
import { Field, btnClass, errorClass, primaryClass, selectClass } from '@/features/shared';
import { messages } from '@/lib/messages.pt-BR';
import { normalizeVideoQuery } from './video-query';
import { KINDS, REGIONS, type CatalogMeta, type Kind, type Region } from './types';

const m = messages.catalog;
const f = m.form;

export interface FormValues {
  namePt: string; patternCode: string; kind: Kind | ''; stressRegions: Region[]; highImpact: boolean; isTechnique: boolean; equipment: string[]; videoQuery: string;
}
export const EMPTY_VALUES: FormValues = { namePt: '', patternCode: '', kind: '', stressRegions: [], highImpact: false, isTechnique: false, equipment: [], videoQuery: '' };
/** Resultado de uma tentativa de gravar: a tela só mostra o que a API confirmou. */
export type SaveResult = { kind: 'ok' } | { kind: 'nothing' } | { kind: 'fail'; code: string | null; text: string };

const toggle = <T,>(list: T[], v: T, on: boolean): T[] => (on ? (list.includes(v) ? list : [...list, v]) : list.filter((x) => x !== v));
const checkClass = 'flex min-h-11 items-center gap-2 text-sm';

/** Formulário de criação e de edição. O botão Salvar só liga com ao menos uma região do corpo marcada. */
export function ExerciseForm({ meta, initial, onSave, onCancel }: {
  meta: CatalogMeta; initial: FormValues; onSave: (v: FormValues) => Promise<SaveResult>; onCancel: () => void;
}) {
  const [v, setV] = useState<FormValues>(initial);
  const [saving, setSaving] = useState(false);
  const [fail, setFail] = useState<{ code: string | null; text: string } | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [touched, setTouched] = useState(false);
  const id = useId();
  const set = <K extends keyof FormValues>(k: K, val: FormValues[K]) => { setV((o) => ({ ...o, [k]: val })); setFail(null); setNote(null); };

  const nameMissing = touched && v.namePt.trim() === '';
  const noRegion = v.stressRegions.length === 0;
  const ready = v.namePt.trim() !== '' && v.patternCode !== '' && v.kind !== '' && !noRegion;
  const preview = v.videoQuery.trim() !== '' ? normalizeVideoQuery(v.videoQuery) : v.namePt.trim() !== '' ? normalizeVideoQuery(v.namePt) : '';
  const on = (code: string) => fail?.code === code;

  async function submit(e: FormEvent) {
    e.preventDefault();
    setTouched(true);
    if (!ready || saving) return;
    setSaving(true);
    setFail(null);
    setNote(null);
    const r = await onSave({ ...v, namePt: v.namePt.trim() });
    setSaving(false);
    if (r.kind === 'fail') setFail({ code: r.code, text: r.text });
    else if (r.kind === 'nothing') setNote(f.nothingToSave);
  }

  return (
    <form onSubmit={(e) => { void submit(e); }} noValidate className="space-y-5">
      <Field label={f.name} value={v.namePt} maxLength={80} autoComplete="off" required
        error={on('EXERCISE_NAME_TAKEN') ? fail?.text : nameMissing ? f.nameRequired : null} onChange={(e) => set('namePt', e.target.value)} />
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label htmlFor={`${id}-pattern`} className="block text-sm font-medium">{f.pattern}</label>
          <select id={`${id}-pattern`} className={selectClass} value={v.patternCode} onChange={(e) => set('patternCode', e.target.value)}>
            <option value="">{f.choose}</option>
            {meta.patterns.map((p) => <option key={p.code} value={p.code}>{p.namePt}</option>)}
          </select>
        </div>
        <div>
          <label htmlFor={`${id}-kind`} className="block text-sm font-medium">{f.kind}</label>
          <select id={`${id}-kind`} className={selectClass} value={v.kind} onChange={(e) => set('kind', e.target.value as Kind)}>
            <option value="">{f.choose}</option>
            {KINDS.map((k) => <option key={k} value={k}>{m.kindName[k]}</option>)}
          </select>
        </div>
      </div>
      <fieldset aria-describedby={`${id}-regions-hint`} className="space-y-1">
        <legend className="text-sm font-medium">{f.regionsLegend}</legend>
        <p id={`${id}-regions-hint`} className="text-sm">{f.regionsHint}</p>
        <div className="grid gap-x-4 sm:grid-cols-2">
          {REGIONS.map((r) => (
            <label key={r} className={checkClass}>
              <input type="checkbox" className="size-5" checked={v.stressRegions.includes(r)} onChange={(e) => set('stressRegions', toggle(v.stressRegions, r, e.target.checked))} />
              {m.region[r]}
            </label>
          ))}
        </div>
        {noRegion && <p role="alert" className={errorClass}>{f.regionsRequired}</p>}
        {on('VALIDATION_FAILED') && <p role="alert" className={errorClass}>{fail?.text}</p>}
      </fieldset>
      <div className="space-y-1">
        <label className={checkClass}>
          <input type="checkbox" className="size-5" checked={v.highImpact} onChange={(e) => set('highImpact', e.target.checked)} aria-describedby={`${id}-impact`} />
          {f.highImpact}
        </label>
        <p id={`${id}-impact`} className="text-sm">{f.highImpactHint}</p>
        <label className={checkClass}>
          <input type="checkbox" className="size-5" checked={v.isTechnique} onChange={(e) => set('isTechnique', e.target.checked)} />
          {f.technique}
        </label>
      </div>
      <fieldset className="space-y-1">
        <legend className="text-sm font-medium">{f.equipmentLegend}</legend>
        <div className="grid gap-x-4 sm:grid-cols-2">
          {meta.equipment.map((c) => (
            <label key={c.code} className={checkClass}>
              <input type="checkbox" className="size-5" checked={v.equipment.includes(c.code)} onChange={(e) => set('equipment', toggle(v.equipment, c.code, e.target.checked))} />
              {c.namePt}
            </label>
          ))}
        </div>
      </fieldset>
      <Field label={f.video} value={v.videoQuery} maxLength={100} autoComplete="off" hint={<>{f.videoHint}{preview && <><br /><span>{f.videoPreview(preview)}</span></>}</>}
        error={on('VIDEO_QUERY_INVALID') ? fail?.text : null} onChange={(e) => set('videoQuery', e.target.value)} />
      {fail && !['EXERCISE_NAME_TAKEN', 'VIDEO_QUERY_INVALID', 'VALIDATION_FAILED'].includes(fail.code ?? '') && <p role="alert" className={errorClass}>{fail.text}</p>}
      {note && <p role="status" className="text-sm">{note}</p>}
      <div className="flex flex-wrap gap-3">
        <button type="submit" className={primaryClass} disabled={!ready || saving}>{saving ? f.saving : f.save}</button>
        <button type="button" className={btnClass} onClick={onCancel}>{m.cancel}</button>
      </div>
    </form>
  );
}
