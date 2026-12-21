import type { BlockKind, ContentBody, Draft, DraftBlock, DraftDay, DraftItem, WeekVersion } from './types';

let seq = 0;
const nextKey = (p: string) => `${p}-${(seq += 1)}`;

/** Item vazio para um exercício escolhido na busca. */
export const newItem = (exercise: { id: string; name: string }): DraftItem => ({
  key: nextKey('novo'), id: null, exerciseId: exercise.id, exerciseName: exercise.name, exerciseArchived: false,
  sets: null, reps: null, perSide: false, durationSec: null, restSec: null, distanceM: null, calories: null,
  loadKind: 'none', loadValue: null, rpe: null, note: null, change: null, retestRecommended: false,
});
export const newBlock = (kind: BlockKind, part: number): DraftBlock => ({ key: nextKey('bloco'), part, kind, title: null, format: null, formatParams: {}, description: null, items: [] });

/** Monta o rascunho a partir da árvore que a API devolveu. */
export function fromVersion(v: WeekVersion): Draft {
  return v.days.map((d) => ({
    dayIndex: d.dayIndex, date: d.date, title: d.title, parts: d.parts,
    blocks: d.blocks.map((b) => ({
      key: b.id, part: b.part, kind: b.kind, title: b.title, format: b.format, formatParams: { ...b.formatParams }, description: b.description,
      items: b.items.map((i) => ({
        key: i.id, id: i.id, exerciseId: i.exerciseId, exerciseName: i.exerciseName, exerciseArchived: i.exerciseArchived,
        sets: i.sets, reps: i.reps, perSide: i.perSide, durationSec: i.durationSec, restSec: i.restSec, distanceM: i.distanceM, calories: i.calories,
        loadKind: i.loadKind, loadValue: i.loadValue, rpe: i.rpe, note: i.note, change: i.change, retestRecommended: i.retestRecommended,
      })),
    })),
  }));
}

/** Corpo do PUT: a árvore inteira. Item que já existia leva o id e `changeKeep`, para manter a marca de mudança. */
export function toBody(draft: Draft): ContentBody {
  return {
    days: draft.map((d) => ({
      dayIndex: d.dayIndex, title: d.title, parts: d.parts,
      blocks: d.blocks.map((b) => ({
        part: b.part, kind: b.kind, title: b.title, format: b.format, formatParams: b.formatParams, description: b.description,
        items: b.items.map((i) => ({
          ...(i.id ? { id: i.id } : {}), exerciseId: i.exerciseId, sets: i.sets, reps: i.reps, perSide: i.perSide, durationSec: i.durationSec, restSec: i.restSec,
          distanceM: i.distanceM, calories: i.calories, loadKind: i.loadKind as 'none' | 'pct_1rm' | 'rpe', loadValue: i.loadValue, rpe: i.rpe, note: i.note, changeKeep: i.id !== null,
        })),
      })),
    })),
  };
}
export const signature = (d: Draft) => JSON.stringify(toBody(d));

/** Itens com carga em kg: a API não aceita gravar kg, então a pessoa precisa trocar a carga antes de salvar. */
export const kgItems = (d: Draft): DraftItem[] => d.flatMap((day) => day.blocks.flatMap((b) => b.items.filter((i) => i.loadKind === 'kg')));

export interface Found { day: DraftDay; block: DraftBlock; item: DraftItem; index: number }
/** Acha o item pela chave do rascunho ou pelo id que a API devolveu. */
export function findItem(d: Draft, keyOrId: string): Found | null {
  for (const day of d) for (const block of day.blocks) {
    const index = block.items.findIndex((i) => i.key === keyOrId || i.id === keyOrId);
    if (index >= 0) return { day, block, item: block.items[index]!, index };
  }
  return null;
}
export const pendingItems = (d: Draft): Found[] => d.flatMap((day) => day.blocks.flatMap((block) => block.items
  .map((item, index) => ({ day, block, item, index })).filter((f) => f.item.change?.state === 'pending')));

export type Action =
  | { type: 'replace'; draft: Draft }
  | { type: 'item'; itemKey: string; patch: Partial<DraftItem> }
  | { type: 'addItem'; blockKey: string; item: DraftItem }
  | { type: 'removeItem'; itemKey: string }
  | { type: 'moveItem'; itemKey: string; dir: -1 | 1 }
  | { type: 'block'; blockKey: string; patch: Partial<Pick<DraftBlock, 'part' | 'kind' | 'title' | 'format' | 'formatParams' | 'description'>> }
  | { type: 'addBlock'; dayIndex: number; block: DraftBlock }
  | { type: 'removeBlock'; blockKey: string }
  | { type: 'addDay'; dayIndex: number }
  | { type: 'removeDay'; dayIndex: number }
  | { type: 'day'; dayIndex: number; patch: Partial<Pick<DraftDay, 'title' | 'parts'>> };

const mapBlocks = (d: Draft, fn: (b: DraftBlock) => DraftBlock): Draft => d.map((day) => {
  const blocks = day.blocks.map(fn);
  return blocks.every((b, i) => b === day.blocks[i]) ? day : { ...day, blocks };
});

/** Muda só o que a ação pede. O que não muda mantém a mesma referência, então a linha não é redesenhada. */
export function draftReducer(d: Draft, a: Action): Draft {
  switch (a.type) {
    case 'replace': return a.draft;
    case 'item': return mapBlocks(d, (b) => (b.items.some((i) => i.key === a.itemKey) ? { ...b, items: b.items.map((i) => (i.key === a.itemKey ? { ...i, ...a.patch } : i)) } : b));
    case 'addItem': return mapBlocks(d, (b) => (b.key === a.blockKey ? { ...b, items: [...b.items, a.item] } : b));
    case 'removeItem': return mapBlocks(d, (b) => (b.items.some((i) => i.key === a.itemKey) ? { ...b, items: b.items.filter((i) => i.key !== a.itemKey) } : b));
    case 'moveItem': return mapBlocks(d, (b) => {
      const at = b.items.findIndex((i) => i.key === a.itemKey);
      const to = at + a.dir;
      if (at < 0 || to < 0 || to >= b.items.length) return b;
      const items = [...b.items];
      [items[at], items[to]] = [items[to]!, items[at]!];
      return { ...b, items };
    });
    case 'block': return mapBlocks(d, (b) => (b.key === a.blockKey ? { ...b, ...a.patch } : b));
    case 'addBlock': return d.map((day) => (day.dayIndex === a.dayIndex ? { ...day, blocks: [...day.blocks, a.block] } : day));
    case 'removeBlock': return d.map((day) => (day.blocks.some((b) => b.key === a.blockKey) ? { ...day, blocks: day.blocks.filter((b) => b.key !== a.blockKey) } : day));
    case 'addDay': return d.some((x) => x.dayIndex === a.dayIndex) ? d : [...d, { dayIndex: a.dayIndex, date: null, title: null, parts: 1, blocks: [] }].sort((x, y) => x.dayIndex - y.dayIndex);
    case 'removeDay': return d.filter((x) => x.dayIndex !== a.dayIndex);
    case 'day': return d.map((day) => (day.dayIndex === a.dayIndex ? { ...day, ...a.patch } : day));
  }
}

const num = (n: number | null) => (n === null ? '' : String(n));
/** Uma linha de texto do item, para comparar versões e para copiar o texto. */
export function itemLine(i: DraftItem): string {
  const volume = i.sets !== null && i.reps !== null ? `${i.sets} x ${i.reps}` : i.sets !== null ? `${i.sets} séries` : i.reps !== null ? `${i.reps} repetições` : '';
  const load = i.loadKind === 'pct_1rm' ? `${num(i.loadValue)} % do 1RM` : i.loadKind === 'rpe' ? `RPE ${num(i.loadValue)}` : i.loadKind === 'kg' ? `${num(i.loadValue)} kg` : '';
  const extra = [i.restSec ? `Descanso de ${i.restSec} s` : '', i.durationSec !== null ? `${i.durationSec} s` : '', i.distanceM !== null ? `${i.distanceM} m` : '', i.calories !== null ? `${i.calories} cal` : '', i.rpe !== null ? `RPE alvo ${i.rpe}` : '', i.note ? `nota: ${i.note}` : ''];
  return [i.exerciseName, volume, load, ...extra].filter(Boolean).join(' · ');
}
const dayLines = (day: DraftDay) => day.blocks.flatMap((b) => b.items.map(itemLine));

export interface DayChange { dayIndex: number; before: string[]; after: string[] }
/** O que mudou do outro lado: por dia, as linhas que só existiam antes e as que só existem agora. Os ids mudam a cada gravação, então a comparação é pelo texto. */
export function summarizeDifference(base: Draft, theirs: Draft): DayChange[] {
  const out: DayChange[] = [];
  const days = [...new Set([...base, ...theirs].map((x) => x.dayIndex))].sort((a, b) => a - b);
  for (const n of days) {
    const a = base.find((x) => x.dayIndex === n);
    const b = theirs.find((x) => x.dayIndex === n);
    const left = a ? dayLines(a) : [];
    const right = b ? dayLines(b) : [];
    const rest = [...right];
    const before = left.filter((l) => { const at = rest.indexOf(l); if (at >= 0) { rest.splice(at, 1); return false; } return true; });
    if (before.length || rest.length) out.push({ dayIndex: n, before, after: rest });
  }
  return out;
}

/** O texto do rascunho como texto simples, para copiar quando a pessoa não puder mais salvar. */
export const draftAsText = (d: Draft): string => d.map((day) => [`Dia ${day.dayIndex}${day.title ? ` · ${day.title}` : ''}`, ...dayLines(day).map((l) => `- ${l}`)].join('\n')).join('\n\n');

/**
 * Leva o rascunho para cima da versão que outra tela gravou. Os ids mudam a cada gravação,
 * então cada item volta a apontar para o item de mesma posição e mesmo exercício; sem par, vira item novo.
 */
export function rebase(mine: Draft, theirs: Draft): Draft {
  return mine.map((day) => {
    const other = theirs.find((x) => x.dayIndex === day.dayIndex);
    const used = new Set<string>();
    const pool = other ? other.blocks.flatMap((b) => b.items) : [];
    return {
      ...day,
      blocks: day.blocks.map((block, bi) => ({
        ...block,
        items: block.items.map((item, ii) => {
          if (!item.id) return item;
          const same = other?.blocks[bi]?.items[ii];
          const match = same && same.exerciseId === item.exerciseId && !used.has(same.key) ? same : pool.find((p) => p.exerciseId === item.exerciseId && !used.has(p.key));
          if (!match) return { ...item, id: null, change: null };
          used.add(match.key);
          return { ...item, id: match.id, change: match.change };
        }),
      })),
    };
  });
}
