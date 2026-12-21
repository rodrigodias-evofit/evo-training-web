'use client';
import Link from 'next/link';
import { useState } from 'react';
import { StateEmpty } from '@/components/states';
import { LoadView } from '@/features/auth';
import { ResponsiveTable, btnClass, errorClass, type Column } from '@/features/shared';
import { formatDate, formatDecimal, formatTime } from '@/lib/format';
import { messages } from '@/lib/messages.pt-BR';
import type { SessionItem } from './api';
import { useSessionList } from './hooks';

const m = messages.sessions;

export const weekdayOf = (iso: string) => new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', weekday: 'long' }).format(new Date(iso));

/** Selo "feito na versão anterior". O treino vale; o selo só diz que a semana foi republicada depois. */
export function SupersededBadge() {
  return <span className="gg-chip" title={m.supersededHelp}>{m.superseded}</span>;
}

/** Sessões do aluno, da mais recente para a mais antiga, com "Carregar mais". */
export function SessionList({ athleteId }: { athleteId: string }) {
  const list = useSessionList(athleteId);
  const [includeEmpty, setIncludeEmpty] = useState(false);
  const active = list.items.filter((s) => s.finishedAt !== null || s.setsDone > 0);
  const emptyCount = list.items.length - active.length;
  const visible = includeEmpty ? list.items : active;
  const columns: Column<SessionItem>[] = [
    {
      key: 'date', label: m.cols.date,
      cell: (s) => (
        <Link href={`/athletes/${athleteId}/sessions/${s.id}`} className="inline-flex min-h-11 items-center">
          {`${formatDate(s.startedAt)} ${formatTime(s.startedAt)}, ${weekdayOf(s.startedAt)}`}
        </Link>
      ),
    },
    { key: 'day', label: m.cols.day, cell: (s) => m.dayLabel(s.dayIndex) },
    {
      key: 'status', label: m.cols.status,
      cell: (s) => (
        <span className={s.finishedAt ? 'gg-chip gg-highlight' : 'gg-chip'}>
          {s.finishedAt ? m.completed : m.unfinished}
        </span>
      ),
    },
    { key: 'effort', label: m.cols.effort, cell: (s) => (s.effortRpe === null ? m.dash : formatDecimal(s.effortRpe)) },
    { key: 'sets', label: m.cols.sets, cell: (s) => String(s.setsDone) },
    { key: 'mark', label: m.cols.mark, cell: (s) => (s.madeOnSupersededVersion ? <SupersededBadge /> : m.dash) },
  ];
  return (
    <LoadView state={list.state} slow={list.slow} reload={() => { void list.reload(); }}>
      {() => (
        <div className="space-y-4">
          {emptyCount > 0 && (
            <label className="flex min-h-11 items-center gap-2">
              <input type="checkbox" className="size-5" checked={includeEmpty} onChange={(e) => setIncludeEmpty(e.target.checked)} />
              {m.withoutSets(emptyCount)}
            </label>
          )}
          {visible.length === 0 ? <StateEmpty title={emptyCount ? m.noActivity : m.empty} /> : <ResponsiveTable label={m.list} rows={visible} columns={columns} />}
          {list.moreFailed && <p role="alert" className={errorClass}>{m.loadMoreError}</p>}
          {list.hasMore && <button type="button" className={btnClass} disabled={list.loadingMore} onClick={() => { void list.loadMore(); }}>{m.loadMore}</button>}
        </div>
      )}
    </LoadView>
  );
}
