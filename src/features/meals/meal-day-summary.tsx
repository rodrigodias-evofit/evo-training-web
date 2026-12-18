import { formatDecimal } from '@/lib/format';
import { messages } from '@/lib/messages.pt-BR';
import type { MealSummary } from './api';

const m = messages.meals;

/** Gramas com uma casa só quando há fração; calorias sempre inteiras. */
export const grams = (n: number) => formatDecimal(n, Number.isInteger(n) ? 0 : 1);
export const kcalText = (n: number) => formatDecimal(n, 0);

/** Cartão do resumo do dia. Os totais vêm prontos da API (só refeições confirmadas; valor nulo não soma). */
export function MealDaySummary({ summary }: { summary: MealSummary }) {
  const t = summary.totals;
  const cells: Array<[string, string]> = [[m.kcal, kcalText(t.kcal)], [m.protein, grams(t.proteinG)], [m.carbs, grams(t.carbsG)], [m.fat, grams(t.fatG)]];
  return (
    <section aria-labelledby="meal-summary-title" className="space-y-2 rounded border border-gray-500 p-4">
      <h3 id="meal-summary-title" className="text-lg font-semibold">{m.summaryTitle}</h3>
      <dl className="grid grid-cols-2 gap-x-4 gap-y-2 sm:grid-cols-4">
        {cells.map(([label, value]) => (
          <div key={label} className="min-w-0">
            <dt className="text-sm">{label}</dt>
            <dd className="text-xl font-semibold">{value}</dd>
          </div>
        ))}
      </dl>
      <p className="text-sm">
        {m.confirmedCount(summary.confirmedCount)}
        {summary.withoutValueCount > 0 && <>{' · '}<span>{m.withoutValue(summary.withoutValueCount)}</span></>}
      </p>
      <p className="text-sm">{m.summaryNote}</p>
    </section>
  );
}
