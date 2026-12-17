'use client';
import Link from 'next/link';
import type { ComponentType } from 'react';
import { StateEmpty, StateError, StateForbidden, StateLoading, StateOffline } from '@/components/states';
import { SessionRevoked } from '@/features/auth';
import { NewVersionButton, PublishedBanner } from '@/features/week-approval';
import { PdfPanel } from '@/features/week-pdf';
import { messages } from '@/lib/messages.pt-BR';
import { formatDay } from './dates';
import { GenerationFailed, GeneratingState } from './GeneratingState';
import { useWeekVersion } from './hooks';
import type { WeekVersion } from './api';

const m = messages.weekRequest;
const linkClass = 'inline-flex min-h-11 items-center underline focus-visible:outline-2 focus-visible:outline-offset-2';

function Notice({ v }: { v: WeekVersion }) {
  const g = v.generation;
  if (g?.status === 'failed') return <GenerationFailed code={g.failureCode} />;
  if (g?.status === 'succeeded' && v.state === 'draft') return <div className="rounded border border-gray-300 p-3"><p className="font-semibold">{m.page.ready}</p><p>{m.page.readyHelp}</p></div>;
  if (v.state === 'draft' && v.source !== 'ai') return <p className="font-semibold">{m.page.readyManual}</p>;
  return null;
}

/**
 * Casca de `/weeks/[versionId]`: mostra a espera da IA, o motivo da falha e, com a versão pronta, o espaço da revisão (`review`).
 * A edição e a revisão são da HIST-ET-014; aqui só se encaixa o componente.
 */
export function WeekVersionScreen({ versionId, isCoach, review: Review }: { versionId: string; isCoach: boolean; review: ComponentType<{ versionId: string }> }) {
  const w = useWeekVersion(versionId);
  const { state } = w;
  switch (state.status) {
    case 'loading': return <StateLoading slow={w.slow} onRetry={() => { void w.reload(); }} />;
    case 'offline': return <StateOffline />;
    case 'forbidden': return <StateForbidden />;
    case 'revoked': return <SessionRevoked />;
    case 'error': return <StateError onRetry={() => { void w.reload(); }} />;
    case 'notFound': return <StateEmpty title={m.page.notFound} />;
    default: break;
  }
  const v = w.version;
  if (!v || !isCoach) return <StateForbidden />;
  const editable = v.state === 'draft' || v.state === 'in_review';
  return (
    <div className="space-y-4">
      <p><Link href={`/athletes/${v.athleteId}`} className={linkClass}>{m.page.backToAthlete}</Link></p>
      <h1 className="break-words text-2xl font-semibold">{m.page.title(formatDay(v.startDate))}</h1>
      <p>{m.page.meta(v.versionNo, m.state[v.state] ?? v.state, m.intentName[v.intent] ?? v.intent)}</p>
      <div role="status" aria-live="polite">{!w.generating && <Notice v={v} />}</div>
      {w.generating && <GeneratingState version={v} canAct={isCoach} />}
      {!w.generating && (
        <>
          {!editable && <PublishedBanner approvedByName={v.approvedByName} publishedAt={v.publishedAt} changeSummary={v.changeSummary} deliveredAt={v.deliveredAt} />}
          {v.state === 'published' && <NewVersionButton versionId={v.versionId} />}
          {v.state === 'published' && <PdfPanel versionId={v.versionId} ownNewVersion={false} />}
          <Review versionId={v.versionId} />
        </>
      )}
    </div>
  );
}
