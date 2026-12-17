'use client';
import Link from 'next/link';
import { StateConsentNeeded, StateEmpty } from '@/components/states';
import { LoadView, nav } from '@/features/auth';
import { ResponsiveTable, btnClass, errorClass, errorText, primaryClass, type Column } from '@/features/shared';
import { formatDate, formatTime } from '@/lib/format';
import { messages } from '@/lib/messages.pt-BR';
import type { PainAlert } from './api';
import { usePainQueue, type SeenFailure } from './hooks';

const m = messages.painAlerts;

function FailureNotice({ f }: { f: SeenFailure }) {
  if (f.status === 403 && f.code === 'CONSENT_REQUIRED') {
    const kind = f.kinds[0] ?? 'health';
    return (
      <StateConsentNeeded missing={messages.consents.kind[kind] ?? messages.consents.kind.health!} unlocks={m.consentUnlocks} unchanged={m.consentUnchanged}
        onGo={() => nav.goTo(`/athletes/${f.athleteId}`)} />
    );
  }
  return <p role="alert" className={errorClass}>{f.offline || f.status === 429 ? errorText(f) : m.markError}</p>;
}

/** Fila dos alertas de dor ainda não vistos. O alerta é um aviso do aluno sobre um exercício, nada mais. */
export function PainAlertQueue() {
  const q = usePainQueue();
  const columns: Column<PainAlert>[] = [
    { key: 'athlete', label: m.cols.athlete, cell: (a) => <Link href={`/athletes/${a.athleteId}`} className="inline-flex min-h-11 items-center underline focus-visible:outline-2 focus-visible:outline-offset-2">{a.athleteName}</Link> },
    { key: 'exercise', label: m.cols.exercise, cell: (a) => a.exerciseName },
    { key: 'when', label: m.cols.when, cell: (a) => `${formatDate(a.createdAt)} ${formatTime(a.createdAt)}` },
    { key: 'note', label: m.cols.note, cell: (a) => a.note ?? m.noNote },
    {
      key: 'action', label: m.cols.action,
      cell: (a) => (
        <span className="flex flex-wrap gap-2">
          <button type="button" className={primaryClass} aria-label={`${m.markSeen}: ${a.athleteName}, ${a.exerciseName}`} onClick={() => { void q.markSeen(a); }}>{m.markSeen}</button>
          <Link href={`/athletes/${a.athleteId}/sessions/${a.sessionId}`} className={`${btnClass} inline-flex items-center`}>{m.openSession}</Link>
        </span>
      ),
    },
  ];
  return (
    <LoadView state={q.state} slow={q.slow} reload={() => { void q.reload(); }}>
      {() => (
        <div className="space-y-4">
          <p className="text-sm">{m.intro}</p>
          {q.failure && <FailureNotice f={q.failure} />}
          {q.gone && <p role="status" className="text-sm">{m.notFound}</p>}
          {q.items.length === 0 ? <StateEmpty title={m.empty} /> : <ResponsiveTable label={m.list} rows={q.items} columns={columns} />}
          {q.moreFailed && <p role="alert" className={errorClass}>{m.loadMoreError}</p>}
          {q.hasMore && <button type="button" className={btnClass} disabled={q.loadingMore} onClick={() => { void q.loadMore(); }}>{m.loadMore}</button>}
        </div>
      )}
    </LoadView>
  );
}
