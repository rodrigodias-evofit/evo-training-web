'use client';
import Link from 'next/link';
import { StateEmpty } from '@/components/states';
import { LoadView, type Loaded } from '@/features/auth';
import { ResponsiveTable, type Column } from '@/features/shared';
import { formatDate, formatDecimal, formatTime } from '@/lib/format';
import { messages } from '@/lib/messages.pt-BR';
import type { SessionDetailData, SessionSet } from './api';
import { useSessionDetail } from './hooks';
import { SupersededBadge, weekdayOf } from './SessionList';

const m = messages.sessions;
const when = (iso: string) => `${formatDate(iso)} ${formatTime(iso)}`;
const num = (n: number | null) => (n === null ? m.dash : formatDecimal(n, Number.isInteger(n) ? 0 : 1));

const columns: Column<SessionSet>[] = [
  { key: 'set', label: m.setCols.set, cell: (s) => String(s.setNo) },
  { key: 'load', label: m.setCols.load, cell: (s) => num(s.loadKg) },
  { key: 'reps', label: m.setCols.reps, cell: (s) => (s.reps === null ? m.dash : String(s.reps)) },
  { key: 'rpe', label: m.setCols.rpe, cell: (s) => num(s.rpe) },
  { key: 'done', label: m.setCols.done, cell: (s) => (s.done ? m.yes : m.no) },
];

/** Séries agrupadas por exercício, na ordem em que o exercício aparece, e cada grupo por número da série. */
export function groupSets(sets: SessionSet[]): Array<{ exerciseId: string; name: string; sets: SessionSet[] }> {
  const groups = new Map<string, { exerciseId: string; name: string; sets: SessionSet[] }>();
  for (const s of sets) {
    const g = groups.get(s.exerciseId) ?? { exerciseId: s.exerciseId, name: s.exerciseName, sets: [] };
    g.sets.push(s);
    groups.set(s.exerciseId, g);
  }
  return [...groups.values()].map((g) => ({ ...g, sets: [...g.sets].sort((a, b) => a.setNo - b.setNo) }));
}

function Ready({ s, athleteId }: { s: SessionDetailData; athleteId: string }) {
  const groups = groupSets(s.sets);
  return (
    <div className="space-y-4">
      <p><Link href={`/athletes/${athleteId}/sessions`} className="inline-flex min-h-11 items-center underline focus-visible:outline-2 focus-visible:outline-offset-2">{m.backToList}</Link></p>
      <section aria-labelledby="session-title" className="space-y-2">
        <h1 id="session-title" className="text-2xl font-semibold">{m.detailTitle}</h1>
        {s.madeOnSupersededVersion && (
          <div className="space-y-1"><SupersededBadge /><p className="text-sm">{m.supersededHelp}</p></div>
        )}
        <dl className="grid gap-x-4 gap-y-1 text-sm sm:grid-cols-[auto_1fr]">
          <dt className="font-medium">{messages.sessions.cols.date}</dt><dd>{when(s.startedAt)}, {weekdayOf(s.startedAt)}</dd>
          <dt className="font-medium">{m.cols.day}</dt><dd>{m.dayLabel(s.dayIndex)}</dd>
          <dt className="font-medium">{m.finished}</dt><dd>{s.finishedAt ? when(s.finishedAt) : m.notFinished}</dd>
          <dt className="font-medium">{m.effort}</dt><dd>{s.effortRpe === null ? m.dash : formatDecimal(s.effortRpe)}</dd>
        </dl>
      </section>
      {s.note && (
        <section aria-labelledby="session-note" className="space-y-1">
          <h2 id="session-note" className="text-lg font-semibold">{m.noteTitle}</h2>
          <p className="whitespace-pre-wrap break-words">{s.note}</p>
        </section>
      )}
      <section aria-labelledby="session-sets" className="space-y-3">
        <h2 id="session-sets" className="text-lg font-semibold">{m.setsTitle}</h2>
        {groups.length === 0 ? <StateEmpty title={m.noSets} /> : groups.map((g) => (
          <div key={g.exerciseId} className="space-y-1">
            <h3 className="font-medium">{g.name}</h3>
            <ResponsiveTable label={m.exerciseSets(g.name)} rows={g.sets} columns={columns} />
          </div>
        ))}
      </section>
    </div>
  );
}

/** Uma sessão do aluno com as séries por exercício e a anotação do aluno. */
export function SessionDetail({ athleteId, sessionId }: { athleteId: string; sessionId: string }) {
  const { state, slow, reload } = useSessionDetail(sessionId);
  if (state.status === 'notFound') return <StateEmpty title={m.notFound} />;
  const view: Loaded<SessionDetailData> = state.status === 'ready' ? state : state.status === 'loading' ? { status: 'loading' } : { status: state.status };
  return (
    <LoadView state={view} slow={slow} reload={() => { void reload(); }}>
      {(s) => <Ready s={s} athleteId={athleteId} />}
    </LoadView>
  );
}
