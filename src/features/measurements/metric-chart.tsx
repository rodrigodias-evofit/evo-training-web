import { messages } from '@/lib/messages.pt-BR';
import { buildChart, formatDay, type Metric, type Point } from './series';

const m = messages.measurements;
export const CHART_W = 320;
export const CHART_H = 160;
const PAD = 24;

/**
 * Gráfico SVG embutido de uma medida (a mesma geometria do aplicativo). Sem atributo `style`, por causa da CSP (L-75):
 * as cores vêm do tema. A imagem tem rótulo, e a tabela ao lado traz os mesmos valores.
 */
export function MetricChart({ metric, points }: { metric: Metric; points: readonly Point[] }) {
  if (points.length === 0) return null;
  const { path, dots } = buildChart(points, CHART_W, CHART_H, PAD);
  const name = m.metric[metric] ?? metric;
  const label = m.chartLabel(name, points.length, formatDay(points[0]!.date), formatDay(points[points.length - 1]!.date));
  return (
    <svg role="img" aria-label={label} viewBox={`0 0 ${CHART_W} ${CHART_H}`} className="gg-card block h-auto w-full max-w-xl">
      {[0, 1, 2, 3, 4].map((i) => {
        const y = PAD + i * (CHART_H - 2 * PAD) / 4;
        return <line key={i} x1={PAD} y1={y} x2={CHART_W - PAD} y2={y} className="stroke-gg-line" strokeDasharray="4 4" />;
      })}
      <path d={path} fill="none" className="stroke-current" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
      {dots.map((d, i) => <circle key={`${d.x}-${d.y}`} cx={d.x} cy={d.y} r={i === dots.length - 1 ? 5 : 3} stroke="currentColor" strokeWidth={2}
        className={i === dots.length - 1 ? 'fill-gg-yellow' : 'fill-current'} />)}
    </svg>
  );
}
