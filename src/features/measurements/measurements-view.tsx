'use client';
import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import { StateEmpty, StateError, StateForbidden, StateLoading, StateOffline } from '@/components/states';
import { useSlowLoading } from '@/components/states/use-slow-loading';
import { SessionRevoked } from '@/features/auth';
import { selectClass } from '@/features/shared';
import { messages } from '@/lib/messages.pt-BR';
import { fetchAllMeasurements, type MeasurementFailure } from './api';
import { MetricChart } from './metric-chart';
import { MetricTable } from './metric-table';
import { METRICS, formatDay, formatDelta, formatValue, seriesFor, summarize, type MeasurementDto, type Metric, type Point, type Summary } from './series';

const m = messages.measurements;

type LoadState = { s: 'loading' } | { s: 'ready'; items: MeasurementDto[] } | ({ s: 'failed' } & MeasurementFailure);

/** Lê todas as medidas. Uma resposta antiga nunca troca a mais nova. Volta a ler quando a rede volta. */
function useMeasurements(athleteId: string) {
  const [state, setState] = useState<LoadState>({ s: 'loading' });
  const seq = useRef(0);
  const load = useCallback(async () => {
    const mine = ++seq.current;
    const r = await fetchAllMeasurements(athleteId);
    if (mine !== seq.current) return;
    setState(r.ok ? { s: 'ready', items: r.items } : { s: 'failed', ...r });
  }, [athleteId]);
  useEffect(() => { void load(); }, [load]); // consulta a API e grava o resultado depois do await
  const reload = useCallback(async () => { setState({ s: 'loading' }); await load(); }, [load]);
  useEffect(() => {
    const on = () => { void reload(); };
    window.addEventListener('online', on);
    return () => window.removeEventListener('online', on);
  }, [reload]);
  const slow = useSlowLoading(state.s === 'loading');
  return { state, slow, reload };
}

const kindNames = (kinds: string[]) => kinds.map((k) => messages.consents.kind[k] ?? k).join(messages.meals.and);

function ConsentMissing({ kinds, athleteId }: { kinds: string[]; athleteId: string }) {
  return (
    <div role="alert" className="gg-card mx-auto max-w-md space-y-2 p-6 text-center">
      <h2>{m.consentTitle(kindNames(kinds))}</h2>
      <p className="text-sm">{m.consentHelp}</p>
      <p><Link href={`/athletes/${athleteId}`} className="inline-flex min-h-11 items-center">{m.consentLink}</Link></p>
    </div>
  );
}

function MetricPicker({ value, onChange }: { value: Metric; onChange: (v: Metric) => void }) {
  return (
    <div className="max-w-xs">
      <label htmlFor="measurement-metric" className="block">{m.metricLabel}</label>
      <select id="measurement-metric" className={selectClass} value={value}
        onChange={(e) => { const v = e.target.value as Metric; if (METRICS.includes(v)) onChange(v); }}>
        {METRICS.map((k) => <option key={k} value={k}>{m.metric[k]}</option>)}
      </select>
    </div>
  );
}

function deltaClass(value: number) {
  if (value < 0) return 'gg-number text-gg-green';
  if (value > 0) return 'gg-number text-gg-blue';
  return 'gg-number';
}

/** Último registro e as diferenças para o primeiro e para o anterior a ele (RF-9.2, L-52). */
function SummaryCard({ summary, unit }: { summary: Summary; unit: string }) {
  const { first, previous, last } = summary;
  return (
    <section aria-labelledby="measurement-summary-title" className="space-y-2 gg-card p-4">
      <h2 id="measurement-summary-title">{m.lastTitle}</h2>
      <p className="gg-number">{m.valueOn(formatValue(last.value), unit, formatDay(last.date))}</p>
      <ul className="space-y-1 text-sm">
        <li><span className={deltaClass(summary.deltaFromFirst)}>{m.delta(formatDelta(summary.deltaFromFirst), unit)}</span> {m.sinceFirst} {m.compared(formatValue(first.value), unit, formatDay(first.date))}</li>
        <li><span className={deltaClass(summary.deltaFromPrevious)}>{m.delta(formatDelta(summary.deltaFromPrevious), unit)}</span> {m.sincePrevious} {m.compared(formatValue(previous.value), unit, formatDay(previous.date))}</li>
      </ul>
    </section>
  );
}

function MetricPanel({ metric, points }: { metric: Metric; points: Point[] }) {
  const summary = summarize(points);
  const name = m.metric[metric] ?? metric;
  if (summary === null) return <StateEmpty title={m.needTwo} description={m.needTwoHelp(name)} />;
  return (
    <div className="space-y-4">
      <SummaryCard summary={summary} unit={m.unit[metric] ?? ''} />
      <MetricChart metric={metric} points={points} />
    </div>
  );
}

/**
 * Medidas do aluno vistas pelo treinador: escolha da medida, último registro com as diferenças, gráfico e tabela por data.
 * Só leitura. Estados: carregando, vazio, erro, sem internet, sem permissão e autorização do aluno que falta.
 */
export function MeasurementsView({ athleteId }: { athleteId: string }) {
  const { state, slow, reload } = useMeasurements(athleteId);
  const [metric, setMetric] = useState<Metric>('weightKg');
  const retry = () => { void reload(); };

  if (state.s === 'loading') return <StateLoading slow={slow} onRetry={retry} />;
  if (state.s === 'failed') {
    if (state.status === 401) return <SessionRevoked />;
    if (state.status === 403 && state.code === 'CONSENT_REQUIRED') return <ConsentMissing kinds={state.kinds.length ? state.kinds : ['health', 'health_diary']} athleteId={athleteId} />;
    if (state.status === 403) return <StateForbidden />;
    if (state.status === 404) return <StateEmpty title={m.notFound} description={m.notFoundHelp} />;
    return state.offline ? <StateOffline /> : <StateError onRetry={retry} />;
  }
  if (state.items.length === 0) return <StateEmpty title={m.empty} />;
  return (
    <div className="space-y-4">
      <p className="text-sm">{m.intro}</p>
      <MetricPicker value={metric} onChange={setMetric} />
      <MetricPanel key={metric} metric={metric} points={seriesFor(state.items, metric)} />
      <MetricTable items={state.items} selected={metric} />
    </div>
  );
}
