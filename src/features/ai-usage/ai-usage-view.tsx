'use client';
import { StateError, StateLoading, StateOffline } from '@/components/states';
import { SessionRevoked, useLoad } from '@/features/auth';
import { messages } from '@/lib/messages.pt-BR';
import { getAiUsage, rowsByKind, type AiUsage, type AiUsageByKind } from './api';
import { formatUsd, usageLevel, usagePercent, type UsageLevel } from './micro';

const m = messages.aiUsage;
const int = new Intl.NumberFormat('pt-BR');

/** `AAAA-MM` vira "dezembro de 2026". Valor fora do formato aparece como veio. */
export function formatMonth(month: string): string {
  const r = /^(\d{4})-(\d{2})$/.exec(month);
  if (!r) return month;
  const d = new Date(Date.UTC(Number(r[1]), Number(r[2]) - 1, 15));
  return new Intl.DateTimeFormat('pt-BR', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(d);
}

/** Recusa para quem não é administrador (treinador e aluno). */
export function AiUsageForbidden() {
  return (
    <div role="alert" className="gg-card mx-auto max-w-md p-6 text-center">
      <h2>{m.forbidden}</h2>
    </div>
  );
}

/** Barra do uso (gasto mais reserva). O desenho é SVG, sem atributo `style` (a CSP não deixa, L-75). */
function UsageBar({ percent, level }: { percent: number; level: UsageLevel }) {
  const filled = Math.min(Math.max(percent, 0), 100);
  return (
    <div className="space-y-1">
      <div role="progressbar" aria-label={m.percent(percent)} aria-valuemin={0} aria-valuemax={100} aria-valuenow={filled}>
        <svg aria-hidden="true" focusable="false" viewBox="0 0 100 4" preserveAspectRatio="none" className="block h-1.5 w-full rounded-full">
          <rect width="100" height="4" className="fill-gg-line" />
          <rect width={filled} height="4" className={level === 'ok' ? 'fill-gg-yellow' : 'fill-gg-ink'} />
        </svg>
      </div>
      <p className="text-sm font-medium">{m.percent(percent)}</p>
    </div>
  );
}

function Band({ data }: { data: AiUsage }) {
  const level = usageLevel(data.spentMicro, data.reservedMicro, data.limitMicro);
  const percent = usagePercent(data.spentMicro, data.reservedMicro, data.limitMicro);
  // A API também calcula o aviso (`warn80`); vale o mais protetor dos dois.
  const warn = level === 'warn' || (level === 'ok' && data.warn80);
  return (
    <section aria-labelledby="ai-usage-band" className="space-y-3 gg-card p-4">
      <h3 id="ai-usage-band" className="sr-only">{m.limit}</h3>
      <dl className="grid gap-2 sm:grid-cols-3">
        <div><dt className="text-sm">{m.spent}</dt><dd className="gg-number">{formatUsd(data.spentMicro)}</dd></div>
        <div><dt className="text-sm">{m.reserved}</dt><dd className="gg-number">{formatUsd(data.reservedMicro)}</dd></div>
        <div><dt className="text-sm">{m.limit}</dt><dd className="gg-number">{level === 'unset' ? '—' : formatUsd(data.limitMicro)}</dd></div>
      </dl>
      {level === 'unset' || percent === null
        ? <p role="status" className="font-medium">{m.unset}</p>
        : <UsageBar percent={percent} level={level} />}
      {warn && <p role="status" className="gg-danger p-3 gg-error">{m.warn80}</p>}
      {level === 'over' && <p role="status" className="gg-danger p-3 gg-error">{m.over}</p>}
    </section>
  );
}

function Counts({ rows }: { rows: AiUsageByKind[] }) {
  const of = (k: AiUsageByKind['kind']) => rows.find((r) => r.kind === k)?.calls ?? 0;
  const failed = rows.reduce((s, r) => s + r.failed, 0);
  const items: [string, number][] = [[m.counts.week, of('week')], [m.counts.meal, of('meal')], [m.counts.bodyfat, of('bodyfat_demo')], [m.counts.failed, failed]];
  return (
    <ul className="grid gap-2 sm:grid-cols-2">
      {items.map(([label, n]) => (
        <li key={label} className="flex items-baseline justify-between gap-3 gg-card px-3 py-2">
          <span>{label}</span><span className="text-lg font-semibold tabular-nums">{int.format(n)}</span>
        </li>
      ))}
    </ul>
  );
}

/** Tabela por tipo: a informação não depende de gráfico. Rola dentro do próprio contêiner a 360 px. */
function KindTable({ rows }: { rows: AiUsageByKind[] }) {
  const total = rows.reduce((t, r) => ({ calls: t.calls + r.calls, succeeded: t.succeeded + r.succeeded, failed: t.failed + r.failed, costMicro: t.costMicro + r.costMicro }),
    { calls: 0, succeeded: 0, failed: 0, costMicro: 0 });
  const cell = 'px-3 py-2 text-right tabular-nums';
  return (
    <section aria-labelledby="ai-usage-table" className="space-y-2">
      <h3 id="ai-usage-table">{m.tableTitle}</h3>
      <div role="region" aria-label={m.tableRegion} tabIndex={0} className="max-w-full overflow-x-auto gg-card focus-visible:outline-2 focus-visible:outline-offset-2">
        <table className="w-full min-w-[32rem] text-left text-sm">
          <thead>
            <tr className="border-b border-gg-line">
              <th scope="col" className="px-3 py-2">{m.cols.kind}</th>
              <th scope="col" className="px-3 py-2 text-right">{m.cols.calls}</th>
              <th scope="col" className="px-3 py-2 text-right">{m.cols.succeeded}</th>
              <th scope="col" className="px-3 py-2 text-right">{m.cols.failed}</th>
              <th scope="col" className="px-3 py-2 text-right">{m.cols.cost}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.kind} className="border-b border-gg-line">
                <th scope="row" className="px-3 py-2">{m.kind[r.kind] ?? r.kind}</th>
                <td className={cell}>{int.format(r.calls)}</td><td className={cell}>{int.format(r.succeeded)}</td>
                <td className={cell}>{int.format(r.failed)}</td><td className={cell}>{formatUsd(r.costMicro)}</td>
              </tr>
            ))}
            <tr>
              <th scope="row" className="px-3 py-2">{m.total}</th>
              <td className={cell}>{int.format(total.calls)}</td><td className={cell}>{int.format(total.succeeded)}</td>
              <td className={cell}>{int.format(total.failed)}</td><td className={cell}>{formatUsd(total.costMicro)}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>
  );
}

export function AiUsageReady({ data }: { data: AiUsage }) {
  const rows = rowsByKind(data.byKind);
  const calls = rows.reduce((s, r) => s + r.calls, 0);
  return (
    <div className="min-w-0 space-y-4">
      <p>{m.intro}</p>
      <p className="font-medium">{m.month(formatMonth(data.month))}</p>
      <Band data={data} />
      <section aria-labelledby="ai-usage-counts" className="space-y-2">
        <h3 id="ai-usage-counts">{m.countsTitle}</h3>
        {calls === 0 ? <p role="status">{m.empty}</p> : <Counts rows={rows} />}
      </section>
      {calls > 0 && <KindTable rows={rows} />}
    </div>
  );
}

/** Tela `/team/ai` (rota 24): limite, gasto, reserva, aviso de 80% e pedidos do mês. Só o administrador vê. */
export function AiUsageView() {
  const { state, reload, slow } = useLoad(getAiUsage);
  switch (state.status) {
    case 'loading': return <StateLoading slow={slow} onRetry={() => { void reload(); }} />;
    case 'offline': return <StateOffline />;
    case 'forbidden': return <AiUsageForbidden />;
    case 'revoked': return <SessionRevoked />;
    case 'error': return <StateError onRetry={() => { void reload(); }} />;
    default: return <AiUsageReady data={state.data} />;
  }
}
