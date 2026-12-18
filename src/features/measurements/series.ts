// Série, diferença e geometria do gráfico das medidas (HIST-ET-025). Funções puras.
// A mesma lógica existe no aplicativo (src/features/body/measurements/series.ts), com os mesmos vetores de teste.
import type { components } from '@/api/schema';

export type MeasurementDto = components['schemas']['MeasurementDto'];
export type Metric = 'weightKg' | 'waistCm' | 'hipCm' | 'chestCm' | 'armCm' | 'thighCm';
export const METRICS: readonly Metric[] = ['weightKg', 'waistCm', 'hipCm', 'chestCm', 'armCm', 'thighCm'];
export interface Point { date: string; value: number }
export interface Summary { first: Point; previous: Point; last: Point; deltaFromFirst: number; deltaFromPrevious: number }

/** Arredonda a 1 casa. `-0` vira `0`. */
const r1 = (n: number) => Math.round(n * 10) / 10 || 0;

/** Ordem de "mais recente" dentro do mesmo dia: `createdAt`, depois `id`. */
const newer = (a: MeasurementDto, b: MeasurementDto) => (a.createdAt !== b.createdAt ? a.createdAt > b.createdAt : a.id > b.id);

/**
 * Pontos de uma medida, em ordem crescente de data. Por data vale o valor não nulo da linha mais recente
 * (`createdAt`, depois `id`). Data sem valor nessa medida não entra.
 */
export function seriesFor(items: readonly MeasurementDto[], metric: Metric): Point[] {
  const best = new Map<string, MeasurementDto>();
  for (const it of items) {
    if (it[metric] === null) continue;
    const cur = best.get(it.measuredOn);
    if (!cur || newer(it, cur)) best.set(it.measuredOn, it);
  }
  return [...best.entries()]
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([date, it]) => ({ date, value: it[metric] as number }));
}

/** Formulário: compara o valor digitado (ainda não guardado) com o primeiro e com o último registro. Lista vazia: `null`. */
export function diffAgainst(points: readonly Point[], typed: number): { fromFirst: number; fromLast: number } | null {
  if (points.length === 0) return null;
  return { fromFirst: r1(typed - points[0]!.value), fromLast: r1(typed - points[points.length - 1]!.value) };
}

/**
 * Tela de evolução (RF-9.2, L-52): o registro olhado é o mais recente (`last`); compara com o primeiro e com o
 * imediatamente anterior a ele (`previous`). Menos de 2 pontos: `null` (estado vazio).
 */
export function summarize(points: readonly Point[]): Summary | null {
  if (points.length < 2) return null;
  const first = points[0]!, previous = points[points.length - 2]!, last = points[points.length - 1]!;
  return { first, previous, last, deltaFromFirst: r1(last.value - first.value), deltaFromPrevious: r1(last.value - previous.value) };
}

const decimal = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
/** Valor com 1 casa e vírgula: `78,1`. */
export const formatValue = (n: number) => decimal.format(r1(n));
/** Diferença com sinal: `+1,2`, `-0,4`; zero fica `0,0`. */
export const formatDelta = (n: number) => { const v = r1(n); return `${v > 0 ? '+' : v < 0 ? '-' : ''}${decimal.format(Math.abs(v))}`; };
/** `AAAA-MM-DD` para `DD/MM/AAAA`, sem passar por fuso. */
export const formatDay = (day: string) => day.split('-').reverse().join('/');

const dayMs = (day: string) => Date.parse(`${day}T00:00:00Z`);

/**
 * Geometria do gráfico: caixa `width` x `height` com margem `pad`. x proporcional à data (primeiro ponto em `pad`,
 * último em `width - pad`); y com folga de 10% da amplitude, valor menor mais abaixo; amplitude zero centraliza a linha.
 */
export function buildChart(points: readonly Point[], width = 320, height = 160, pad = 24): { path: string; dots: Array<{ x: number; y: number; label: string }> } {
  if (points.length === 0) return { path: '', dots: [] };
  const t0 = dayMs(points[0]!.date), t1 = dayMs(points[points.length - 1]!.date);
  const values = points.map((p) => p.value);
  const min = Math.min(...values), max = Math.max(...values);
  const span = max - min;
  const lo = min - span * 0.1, hi = max + span * 0.1;
  const innerW = width - 2 * pad, innerH = height - 2 * pad;
  const round2 = (n: number) => Math.round(n * 100) / 100;
  const dots = points.map((p) => {
    const x = t1 === t0 ? width / 2 : pad + ((dayMs(p.date) - t0) / (t1 - t0)) * innerW;
    const y = span === 0 ? height / 2 : pad + ((hi - p.value) / (hi - lo)) * innerH;
    return { x: round2(x), y: round2(y), label: `${formatDay(p.date)}: ${formatValue(p.value)}` };
  });
  const path = dots.map((d, i) => `${i === 0 ? 'M' : 'L'} ${d.x} ${d.y}`).join(' ');
  return { path, dots };
}
