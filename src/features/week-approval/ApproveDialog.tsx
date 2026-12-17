'use client';
import Link from 'next/link';
import { useState } from 'react';
import { StateEmpty, StateError, StateForbidden, StateLoading, StateOffline } from '@/components/states';
import { SessionRevoked } from '@/features/auth';
import { messages } from '@/lib/messages.pt-BR';
import type { Approved, WeekVersion } from './api';
import { ApprovePanel } from './ApprovePanel';
import { formatDay } from './dates';
import { useApprovalData, useWeekVersion } from './hooks';
import { NewVersionButton } from './NewVersionButton';
import { PublishedBanner } from './PublishedBanner';

const m = messages.weekApproval;
const linkClass = 'inline-flex min-h-11 items-center underline focus-visible:outline-2 focus-visible:outline-offset-2';

function Loaded({ version, onChanged }: { version: WeekVersion; onChanged: () => void }) {
  const data = useApprovalData(version.versionId);
  const [published, setPublished] = useState<Approved | null>(null);
  if (published) {
    return (
      <div className="space-y-4">
        <p role="status" className="font-semibold">{m.published}</p>
        <PublishedBanner approvedByName={published.approvedByName} publishedAt={published.publishedAt} changeSummary={published.changeSummary} deliveredAt={null} />
        <NewVersionButton versionId={published.versionId} />
        <p><Link href={`/weeks/${published.versionId}`} className={linkClass}>{m.backToWeek}</Link></p>
      </div>
    );
  }
  const { state } = data;
  switch (state.status) {
    case 'loading': return <StateLoading slow={data.slow} onRetry={() => { void data.reload(); }} />;
    case 'offline': return <StateOffline />;
    case 'forbidden': return <StateForbidden />;
    case 'revoked': return <SessionRevoked />;
    case 'error': return <StateError onRetry={() => { void data.reload(); }} />;
    case 'notFound': return <StateEmpty title={messages.weekRequest.page.notFound} />;
    default:
      return (
        <ApprovePanel versionId={version.versionId} validation={state.data.validation} diff={state.data.diff} onPublished={setPublished}
          onStale={onChanged} onRefresh={() => { void data.refreshValidation(); }} />
      );
  }
}

/** Tela de aprovação (`/weeks/[versionId]/approve`). Só o treinador vê e usa; versão já publicada mostra o banner e "Criar nova versão". */
export function ApproveDialog({ versionId, isCoach }: { versionId: string; isCoach: boolean }) {
  const detail = useWeekVersion(versionId);
  const { state } = detail;
  let body;
  if (!isCoach) body = <StateForbidden />;
  else {
    switch (state.status) {
      case 'loading': body = <StateLoading slow={detail.slow} onRetry={() => { void detail.reload(); }} />; break;
      case 'offline': body = <StateOffline />; break;
      case 'forbidden': body = <StateForbidden />; break;
      case 'revoked': body = <SessionRevoked />; break;
      case 'error': body = <StateError onRetry={() => { void detail.reload(); }} />; break;
      case 'notFound': body = <StateEmpty title={messages.weekRequest.page.notFound} />; break;
      default: {
        const v = state.data;
        if (v.view !== 'coach') { body = <StateForbidden />; break; }
        body = (
          <div className="space-y-4">
            <p className="break-words">{m.weekOf(formatDay(v.startDate), v.versionNo)}</p>
            {v.state === 'published' || v.state === 'archived' ? (
              <>
                <PublishedBanner approvedByName={v.approvedByName} publishedAt={v.publishedAt} changeSummary={v.changeSummary} deliveredAt={v.deliveredAt} />
                {v.state === 'published' && <NewVersionButton versionId={v.versionId} />}
                <p><Link href={`/weeks/${v.versionId}`} className={linkClass}>{m.backToWeek}</Link></p>
              </>
            ) : v.generation?.status === 'queued' || v.generation?.status === 'running' ? (
              <>
                <p role="status">{m.generating}</p>
                <p><Link href={`/weeks/${v.versionId}`} className={linkClass}>{m.backToWeek}</Link></p>
              </>
            ) : <Loaded version={v} onChanged={() => { void detail.reload(true); }} />}
          </div>
        );
      }
    }
  }
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-semibold">{m.title}</h1>
      {body}
    </div>
  );
}
