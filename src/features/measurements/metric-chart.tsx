import { messages } from '@/lib/messages.pt-BR';
import { buildChart, formatDay, type Metric, type Point } from './series';

const m = messages.measurements;
export const CHART_W = 320;
export const CHART_H = 160;
const PAD = 24;

/**
 * Gráfico SVG embutido de uma medida (a mesma geometria do aplicativo). Sem atributo `style`, por causa da CSP (L-75):
 * a cor vem de `currentColor`. A imagem tem rótulo, e a tabela ao lado traz os mesmos valores.
 */
export function MetricChart({ metric, points }: { metric: Metric; points: readonly Point[] }) {
  if (points.length === 0) return null;
  const { path, dots } = buildChart(points, CHART_W, CHART_H, PAD);
  const name = m.metric[metric] ?? metric;
  const label = m.chartLabel(name, points.length, formatDay(points[0]!.date), formatDay(points[points.length - 1]!.date));
  return (
    <svg role="img" aria-label={label} viewBox={`0 0 ${CHART_W} ${CHART_H}`} className="h-auto w-full max-w-xl">
      <line x1={PAD} y1={CHART_H - PAD} x2={CHART_W - PAD} y2={CHART_H - PAD} className="stroke-gray-400" strokeWidth={1} />
      <line x1={PAD} y1={PAD} x2={PAD} y2={CHART_H - PAD} className="stroke-gray-400" strokeWidth={1} />
      <path d={path} fill="none" className="stroke-current" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
      {dots.map((d) => <circle key={`${d.x}-${d.y}`} cx={d.x} cy={d.y} r={4} className="fill-current" />)}
    </svg>
  );
}
