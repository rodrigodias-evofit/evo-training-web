import type { components } from '@/api/schema';
import { messages } from '@/lib/messages.pt-BR';

type Schemas = components['schemas'];
export type Wod = Schemas['Wod'];
export type WodRequest = Schemas['WodRequest'];
export type FormatInfo = Schemas['CatalogMeta']['formats'][number];
export type Modality = WodRequest['modality'];

/** Rascunho na tela: todo número é texto até virar pedido, para a pessoa poder digitar e apagar sem perder o campo. */
export interface MovementDraft {
  key: string; exerciseId: string; exerciseName: string; reps: string; durationSec: string; distanceM: string; calories: string;
  rxText: string; scaledExerciseId: string; scaledExerciseName: string; scaledText: string;
}
export interface BlockDraft { key: string; title: string; description: string; movements: MovementDraft[] }
export interface WodDraft {
  title: string; format: string; params: Record<string, string>; timeCapMin: string; modality: Modality; pairSplit: '' | 'alternate' | 'free';
  cohortId: string; cohortName: string; notes: string; blocks: BlockDraft[];
}

/** Regras locais. R07, R11 e FORMAT repetem as do servidor; as outras só avisam cedo. O servidor decide. */
export type Rule = 'R07' | 'R11' | 'FORMAT' | 'EMPTY' | 'TITLE' | 'EXERCISE' | 'RANGE';
export type Violation = { rule: Rule; path: string };

/** A página do WOD aceita até 13 movimentos (14 ou mais bloqueia), a mesma regra do servidor. */
export const MAX_MOVEMENTS = 13;
export const MAX_BLOCKS = 5;
export const MAX_PER_BLOCK = 12;
const MAX_TIME_CAP_MIN = 120;
const PARAM_KEYS = ['minutes', 'rounds', 'step', 'everyMin', 'times'] as const;
const MEASURES = ['reps', 'durationSec', 'distanceM', 'calories'] as const;
const MEASURE_MAX: Record<(typeof MEASURES)[number], number> = { reps: 999, durationSec: 7200, distanceM: 100000, calories: 999 };

let seq = 0;
const nextKey = () => `k${(seq += 1)}`;

export const newMovement = (): MovementDraft => ({
  key: nextKey(), exerciseId: '', exerciseName: '', reps: '', durationSec: '', distanceM: '', calories: '', rxText: '', scaledExerciseId: '', scaledExerciseName: '', scaledText: '',
});
export const newBlock = (): BlockDraft => ({ key: nextKey(), title: '', description: '', movements: [newMovement()] });
export const newDraft = (formats: FormatInfo[]): WodDraft => ({
  title: '', format: formats[0]?.code ?? '', params: {}, timeCapMin: '', modality: 'solo', pairSplit: '', cohortId: '', cohortName: '', notes: '', blocks: [newBlock()],
});

const asText = (n: number | null) => (n === null ? '' : String(n));

/** Rascunho a partir de um WOD que a API devolveu. */
export function fromWod(w: Wod): WodDraft {
  return {
    title: w.title, format: w.format, params: Object.fromEntries(PARAM_KEYS.flatMap((k) => (w.formatParams[k] === null ? [] : [[k, String(w.formatParams[k])]]))),
    timeCapMin: w.timeCapSec === null ? '' : String(Math.ceil(w.timeCapSec / 60)), modality: w.modality, pairSplit: w.pairSplit ?? '',
    cohortId: w.cohortId ?? '', cohortName: w.cohortName ?? '', notes: w.notes ?? '',
    blocks: w.blocks.map((b) => ({
      key: nextKey(), title: b.title ?? '', description: b.description ?? '',
      movements: b.movements.map((m) => ({
        key: nextKey(), exerciseId: m.exerciseId, exerciseName: m.exerciseName, reps: asText(m.reps), durationSec: asText(m.durationSec), distanceM: asText(m.distanceM),
        calories: asText(m.calories), rxText: m.rxText ?? '', scaledExerciseId: m.scaledExerciseId ?? '', scaledExerciseName: m.scaledExerciseName ?? '', scaledText: m.scaledText ?? '',
      })),
    })),
  };
}

const INT = /^\d+$/;
const toInt = (s: string): number | null => (INT.test(s.trim()) ? Number(s.trim()) : null);
const orNull = (s: string): string | null => (s.trim() === '' ? null : s.trim());

/** Pedido da API a partir do rascunho (só chamar sem violações). Só os parâmetros do formato escolhido vão preenchidos. */
export function toRequest(d: WodDraft, formats: FormatInfo[]): WodRequest {
  const names = new Set(formats.find((f) => f.code === d.format)?.params.map((p) => p.name) ?? []);
  const param = (k: (typeof PARAM_KEYS)[number]) => (names.has(k) ? toInt(d.params[k] ?? '') : null);
  const num = (s: string) => (s.trim() === '' ? null : toInt(s));
  return {
    title: d.title.trim(), format: d.format as WodRequest['format'],
    formatParams: { minutes: param('minutes'), rounds: param('rounds'), step: param('step'), everyMin: param('everyMin'), times: param('times') },
    timeCapSec: d.timeCapMin.trim() === '' ? null : (toInt(d.timeCapMin) ?? 0) * 60, modality: d.modality, pairSplit: d.modality === 'pair' && d.pairSplit !== '' ? d.pairSplit : null,
    cohortId: d.cohortId === '' ? null : d.cohortId, notes: orNull(d.notes),
    blocks: d.blocks.map((b) => ({
      title: orNull(b.title), description: orNull(b.description),
      movements: b.movements.map((m) => ({
        exerciseId: m.exerciseId, reps: num(m.reps), durationSec: num(m.durationSec), distanceM: num(m.distanceM), calories: num(m.calories),
        rxText: orNull(m.rxText), scaledExerciseId: m.scaledExerciseId === '' ? null : m.scaledExerciseId, scaledText: orNull(m.scaledText),
      })),
    })),
  };
}

const inRange = (s: string, max: number) => { const n = toInt(s); return n !== null && n >= 1 && n <= max; };
export const movementPath = (bi: number, mi: number) => `blocks.${bi}.movements.${mi}`;

/** Mesmas regras R07, R11 e FORMAT do servidor, mais o que a tela pode avisar antes (título, exercício, medida, faixas). */
export function validateWodDraft(d: WodDraft, formats: FormatInfo[]): Violation[] {
  const v: Violation[] = [];
  if (d.title.trim() === '') v.push({ rule: 'TITLE', path: 'title' });
  const fmt = formats.find((f) => f.code === d.format);
  if (!fmt) v.push({ rule: 'FORMAT', path: 'format' });
  for (const p of fmt?.params ?? []) {
    const n = toInt(d.params[p.name] ?? '');
    if (n === null || n < p.min || n > p.max) v.push({ rule: 'FORMAT', path: `formatParams.${p.name}` });
  }
  if (d.modality === 'pair' && d.pairSplit === '') v.push({ rule: 'FORMAT', path: 'pairSplit' });
  if (d.timeCapMin.trim() !== '' && !inRange(d.timeCapMin, MAX_TIME_CAP_MIN)) v.push({ rule: 'RANGE', path: 'timeCapSec' });
  const total = d.blocks.reduce((n, b) => n + b.movements.length, 0);
  if (total > MAX_MOVEMENTS) v.push({ rule: 'R07', path: 'blocks' });
  d.blocks.forEach((b, bi) => {
    if (b.movements.length === 0) v.push({ rule: 'EMPTY', path: `blocks.${bi}` });
    b.movements.forEach((m, mi) => {
      const at = movementPath(bi, mi);
      if (m.exerciseId === '') v.push({ rule: 'EXERCISE', path: `${at}.exerciseId` });
      for (const k of MEASURES) if (m[k].trim() !== '' && !inRange(m[k], MEASURE_MAX[k])) v.push({ rule: 'RANGE', path: `${at}.${k}` });
      if (MEASURES.every((k) => m[k].trim() === '')) v.push({ rule: 'EMPTY', path: at });
      const reps = toInt(m.reps);
      if (d.modality === 'trio' && reps !== null && reps >= 1 && reps % 3 !== 0) v.push({ rule: 'R11', path: `${at}.reps` });
    });
  });
  return v;
}

/** Menor múltiplo de 3 acima da repetição digitada (para a mensagem do trio). */
export const nextTrioReps = (reps: number) => Math.ceil(reps / 3) * 3;

/** Rodapé de divisão, igual ao do servidor. Dupla: revezam ou divisão livre. Trio: repetições por atleta, um número só se todos dão o mesmo. */
export function trioFooterPreview(d: WodDraft, nameOf: (id: string) => string): string | null {
  const f = messages.wods.footer;
  if (d.modality === 'pair') return d.pairSplit === '' ? null : d.pairSplit === 'alternate' ? f.pairAlternate : f.pairFree;
  if (d.modality !== 'trio') return null;
  const per: { id: string; n: number }[] = [];
  for (const b of d.blocks) {
    for (const m of b.movements) {
      const reps = toInt(m.reps);
      if (reps !== null && reps >= 3 && reps % 3 === 0) per.push({ id: m.exerciseId, n: reps / 3 });
    }
  }
  if (per.length === 0) return null;
  if (new Set(per.map((p) => p.n)).size === 1) return f.perAthlete(per[0]!.n);
  return per.map((p) => f.perAthleteNamed(nameOf(p.id), p.n)).join(' · ');
}

/** Texto do erro de uma violação, local ou vinda do servidor (`rule` e `path` do contrato). */
export function violationText(rule: string, path: string, d: WodDraft, formats: FormatInfo[]): string {
  const r = messages.wods.rule;
  switch (rule) {
    case 'TITLE': return r.TITLE;
    case 'EXERCISE': return r.EXERCISE;
    case 'R07': return r.R07;
    case 'R10': return r.R10;
    case 'R11': {
      const [, bi, , mi] = path.split('.');
      const reps = toInt(d.blocks[Number(bi)]?.movements[Number(mi)]?.reps ?? '') ?? 0;
      return r.R11(reps, nextTrioReps(reps));
    }
    case 'EMPTY': return path.split('.').length <= 2 ? r.EMPTY_BLOCK : r.EMPTY;
    case 'RANGE': return path === 'timeCapSec' ? r.TIMECAP : r.RANGE;
    case 'FORMAT': {
      if (path === 'format') return r.FORMAT;
      if (path === 'pairSplit') return r.FORMAT_PAIR;
      const p = formats.find((f) => f.code === d.format)?.params.find((x) => `formatParams.${x.name}` === path);
      return p ? r.FORMAT_PARAM(p.min, p.max) : r.FORMAT_PARAM_FREE;
    }
    default: return r.GENERIC;
  }
}

/** Troca dois itens de lugar. Fora da lista, devolve a mesma lista. */
function swap<T>(list: T[], from: number, to: number): T[] {
  if (from < 0 || to < 0 || from >= list.length || to >= list.length || from === to) return list;
  const out = [...list];
  [out[from], out[to]] = [out[to]!, out[from]!];
  return out;
}

/** Sobe (`-1`) ou desce (`+1`) um movimento dentro do bloco. No topo ou no fim do bloco, nada muda. */
export function moveMovement(d: WodDraft, bi: number, mi: number, delta: -1 | 1): WodDraft {
  const b = d.blocks[bi];
  if (!b) return d;
  const movements = swap(b.movements, mi, mi + delta);
  return movements === b.movements ? d : { ...d, blocks: d.blocks.map((x, i) => (i === bi ? { ...x, movements } : x)) };
}

/** Sobe (`-1`) ou desce (`+1`) um bloco inteiro, com os movimentos dele. No topo ou no fim, nada muda. */
export function moveBlock(d: WodDraft, bi: number, delta: -1 | 1): WodDraft {
  const blocks = swap(d.blocks, bi, bi + delta);
  return blocks === d.blocks ? d : { ...d, blocks };
}

/** Rascunho com chaves novas: um rascunho guardado no aparelho pode repetir chaves que esta página ainda vai criar. */
export const withFreshKeys = (d: WodDraft): WodDraft => ({
  ...d, blocks: d.blocks.map((b) => ({ ...b, key: nextKey(), movements: b.movements.map((x) => ({ ...x, key: nextKey() })) })),
});
