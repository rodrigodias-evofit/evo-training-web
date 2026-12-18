import { messages } from '@/lib/messages.pt-BR';
import { METRICS, formatDay, formatValue, seriesFor, type MeasurementDto, type Metric } from './series';

const m = messages.measurements;

export type TableRow = { date: string; values: Record<Metric, number | null> };

/** Uma linha por data (a mais recente primeiro), com o valor de cada medida pela mesma regra do gráfico (`seriesFor`). */
export function tableRows(items: readonly MeasurementDto[]): TableRow[] {
  const byDate = new Map<string, TableRow>();
  for (const metric of METRICS) {
    for (const p of seriesFor(items, metric)) {
      const row = byDate.get(p.date) ?? { date: p.date, values: { weightKg: null, waistCm: null, hipCm: null, chestCm: null, armCm: null, thighCm: null } };
      row.values[metric] = p.value;
      byDate.set(p.date, row);
    }
  }
  return [...byDate.values()].sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
}

/**
 * Tabela por data com todas as medidas: a informação do gráfico não depende da imagem. A tabela rola dentro do próprio
 * contêiner (a página não rola de lado a 360 px). A coluna da medida escolhida fica em destaque.
 */
export function MetricTable({ items, selected }: { items: readonly MeasurementDto[]; selected: Metric }) {
  const rows = tableRows(items);
  return (
    <section aria-labelledby="measurements-table-title" className="space-y-2">
      <h2 id="measurements-table-title" className="text-lg font-semibold">{m.tableTitle}</h2>
      <div role="region" aria-label={m.tableRegion} tabIndex={0} className="max-w-full overflow-x-auto rounded border border-gray-500 focus-visible:outline-2 focus-visible:outline-offset-2">
        <table className="min-w-[36rem] w-full text-left text-sm">
          <thead>
            <tr className="border-b border-gray-300">
              <th scope="col" className="px-3 py-2 font-semibold">{m.date}</th>
              {METRICS.map((k) => (
                <th key={k} scope="col" className={`px-3 py-2 text-right ${k === selected ? 'font-bold underline' : 'font-semibold'}`}>
                  {m.column(m.metric[k] ?? k, m.unit[k] ?? '')}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.date} className="border-b border-gray-300 last:border-b-0">
                <th scope="row" className="px-3 py-2 font-medium whitespace-nowrap">{formatDay(r.date)}</th>
                {METRICS.map((k) => {
                  const v = r.values[k];
                  return <td key={k} className={`px-3 py-2 text-right tabular-nums ${k === selected ? 'font-semibold' : ''}`}>{v === null ? m.dash : formatValue(v)}</td>;
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
