'use client';
import { messages } from '@/lib/messages.pt-BR';
import { SYMBOL, CATEGORIES, type Category, type DiffResponse } from './types';

const m = messages.weekReview;
const btn = 'gg-filter';

/** Sete botões de alternância e "Todas". Sem nenhum marcado, a lista mostra tudo. */
export function CategoryFilter({ counts, selected, onChange }: { counts: DiffResponse['counts'] | null; selected: ReadonlySet<Category>; onChange: (next: Set<Category>) => void }) {
  const toggle = (c: Category) => { const next = new Set(selected); if (next.has(c)) next.delete(c); else next.add(c); onChange(next); };
  return (
    <div role="group" aria-label={m.filter} className="flex flex-wrap gap-2">
      <button type="button" aria-pressed={selected.size === 0} onClick={() => onChange(new Set())} className={btn}>{m.filterAll}</button>
      {CATEGORIES.map((c) => (
        <button key={c} type="button" aria-pressed={selected.has(c)} onClick={() => toggle(c)} className={btn}>
          <span aria-hidden="true">{SYMBOL[c]}</span>
          <span>{counts ? m.categoryFilterLabel(m.category[c], counts[c]) : m.category[c]}</span>
        </button>
      ))}
    </div>
  );
}
