import { messages } from '@/lib/messages.pt-BR';
import { SYMBOL, type Category, type DraftItem } from './types';

const m = messages.weekReview;
/** Cor de apoio. O símbolo e o texto dizem a categoria; a cor só reforça. */
const TONE: Record<Category, string> = {
  up: 'border-green-800 text-green-900', down: 'border-amber-800 text-amber-900', swapped: 'border-blue-800 text-blue-900', added: 'border-teal-800 text-teal-900',
  removed: 'border-red-800 text-red-900', same: 'border-gray-600 text-gray-800', format_order: 'border-purple-800 text-purple-900',
};

/** Selo de uma categoria da diferença: símbolo e nome por extenso. */
export function CategoryBadge({ category }: { category: Category }) {
  return (
    <span className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 text-sm font-medium ${TONE[category]}`} title={m.categoryHelp[category]}>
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
