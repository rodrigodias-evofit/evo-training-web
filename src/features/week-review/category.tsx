import { messages } from '@/lib/messages.pt-BR';
import { SYMBOL, type Category, type DraftItem } from './types';

const m = messages.weekReview;
/** Selo de uma categoria da diferença: símbolo e nome por extenso. */
export function CategoryBadge({ category }: { category: Category }) {
  return (
    <span className={category === 'same' ? 'gg-chip' : 'gg-chip gg-highlight'} title={m.categoryHelp[category]}>
      <span aria-hidden="true">{SYMBOL[category]}</span>
      <span>{m.category[category]}</span>
    </span>
  );
}

const number = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2 });
export const fmtNumber = (n: number) => number.format(n);
/** A carga do item como o treinador lê: "80 % do 1RM", "RPE 7" ou "—". */
export function loadText(kind: DraftItem['loadKind'], value: number | null): string {
  if (kind === 'none' || value === null) return m.noLoad;
  return kind === 'pct_1rm' ? m.loadPct(fmtNumber(value)) : kind === 'rpe' ? m.loadRpe(fmtNumber(value)) : m.loadKg(fmtNumber(value));
}
/** O valor mudado pela IA, com a unidade do campo. */
export const changeValue = (field: 'pct_1rm' | 'rpe', v: number): string => (field === 'pct_1rm' ? `${fmtNumber(v)} %` : `RPE ${fmtNumber(v)}`);
