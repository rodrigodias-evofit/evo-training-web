import { messages } from '@/lib/messages.pt-BR';
import type { DraftItem, LoadKind } from './types';

const m = messages.weekReview;
/** Faixas do contrato (ItemInput). A API continua sendo quem decide; aqui só se evita um envio que ela recusaria. */
export const LIMITS = { sets: [1, 20], reps: [1, 200], durationSec: [1, 7200], restSec: [1, 3600], distanceM: [1, 100000], calories: [1, 1000] } as const;
export const NOTE_MAX = 120;

export interface Form {
  exerciseId: string | null; exerciseName: string; sets: string; reps: string; perSide: boolean; durationSec: string; restSec: string; distanceM: string; calories: string;
  loadKind: LoadKind; loadValue: string; rpe: string; note: string;
}
export type FieldName = 'sets' | 'reps' | 'durationSec' | 'restSec' | 'distanceM' | 'calories' | 'loadKind' | 'loadValue' | 'rpe' | 'note' | 'exercise';
const text = (n: number | null) => (n === null ? '' : String(n).replace('.', ','));

export const toForm = (i: DraftItem | null): Form => ({
  exerciseId: i?.exerciseId ?? null, exerciseName: i?.exerciseName ?? '', sets: text(i?.sets ?? null), reps: text(i?.reps ?? null), perSide: i?.perSide ?? false,
  durationSec: text(i?.durationSec ?? null), restSec: text(i?.restSec ?? null), distanceM: text(i?.distanceM ?? null), calories: text(i?.calories ?? null),
  loadKind: i?.loadKind ?? 'none', loadValue: text(i?.loadValue ?? null), rpe: text(i?.rpe ?? null), note: i?.note ?? '',
});

/** Converte "82,5" em 82.5. Devolve `undefined` quando não é número. */
export function parseNumber(s: string): number | null | undefined {
  const t = s.trim().replace(',', '.');
  if (t === '') return null;
  return /^\d+(\.\d{1,2})?$/.test(t) ? Number(t) : undefined;
}
const half = (n: number) => Number.isInteger(n * 2);

export interface Parsed { errors: Partial<Record<FieldName, string>>; patch: Partial<DraftItem> }
/** Confere os campos e monta o que vai para o rascunho. */
export function parseForm(f: Form): Parsed {
  const errors: Parsed['errors'] = {};
  const patch: Partial<DraftItem> = { perSide: f.perSide };
  const int = (field: 'sets' | 'reps' | 'durationSec' | 'restSec' | 'distanceM' | 'calories') => {
    const [min, max] = LIMITS[field];
    const t = f[field].trim();
    if (t === '') { patch[field] = null; return; }
    const n = /^\d+$/.test(t) ? Number(t) : NaN;
    if (!(n >= min && n <= max)) errors[field] = m.intRange(min, max); else patch[field] = n;
  };
  (['sets', 'reps', 'durationSec', 'restSec', 'distanceM', 'calories'] as const).forEach(int);
  if (f.exerciseId === null) errors.exercise = m.searchHint;
  const value = parseNumber(f.loadValue);
  if (f.loadKind === 'kg') errors.loadKind = m.loadKgOption;
  else if (f.loadKind === 'none') { if (f.loadValue.trim() !== '') errors.loadValue = m.loadNeedsKind; else patch.loadValue = null; }
  else if (value === undefined) errors.loadValue = f.loadKind === 'pct_1rm' ? m.pctRange : m.numRange(1, 10);
  else if (value !== null && f.loadKind === 'pct_1rm' && !(value >= 1 && value <= 130)) errors.loadValue = m.pctRange;
  else if (value !== null && f.loadKind === 'rpe' && !(value >= 1 && value <= 10 && half(value))) errors.loadValue = m.numRange(1, 10);
  else patch.loadValue = value;
  if (f.loadKind !== 'kg') patch.loadKind = f.loadKind;
  const rpe = parseNumber(f.rpe);
  if (rpe === undefined || (rpe !== null && !(rpe >= 1 && rpe <= 10 && half(rpe)))) errors.rpe = m.numRange(1, 10); else patch.rpe = rpe;
  if (f.note.length > NOTE_MAX) errors.note = m.noteCount(f.note.length); else patch.note = f.note.trim() === '' ? null : f.note;
  if (f.exerciseId) { patch.exerciseId = f.exerciseId; patch.exerciseName = f.exerciseName; }
  return { errors, patch };
}
