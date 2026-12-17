import { messages } from '@/lib/messages.pt-BR';
import { CategoryBadge } from './category';
import { CATEGORIES } from './types';

const m = messages.weekReview;
/** As 7 categorias com a explicação de uma linha cada. */
export function Legend() {
  return (
    <details className="rounded border border-gray-400 p-3">
      <summary className="min-h-11 cursor-pointer py-2 font-medium focus-visible:outline-2 focus-visible:outline-offset-2">{m.legend}</summary>
      <ul aria-label={m.legend} className="mt-2 space-y-2">
        {CATEGORIES.map((c) => (
          <li key={c} className="flex flex-wrap items-center gap-2"><CategoryBadge category={c} /><span className="text-sm">{m.categoryHelp[c]}</span></li>
        ))}
      </ul>
    </details>
  );
}
