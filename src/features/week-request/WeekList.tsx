'use client';
import Link from 'next/link';
import { useState } from 'react';
import { StateEmpty, StateError, StateForbidden, StateLoading, StateOffline } from '@/components/states';
import { SessionRevoked, useLoad } from '@/features/auth';
import { attempt, btnClass } from '@/features/shared';
import { messages } from '@/lib/messages.pt-BR';
import { fetchWeekList, type WeekListItem } from './api';
import { formatDay } from './dates';

const m = messages.weekRequest;
const linkClass = 'inline-flex min-h-11 items-center underline focus-visible:outline-2 focus-visible:outline-offset-2';

function Item({ w }: { w: WeekListItem }) {
  return (
    <li className="space-y-1 rounded border border-gray-300 p-3">
      <Link href={`/weeks/${w.versionId}`} className={`${linkClass} break-words font-medium`}>{m.list.weekOf(formatDay(w.startDate))}</Link>
      <p className="break-words text-sm">{m.list.line(w.versionNo, m.state[w.state] ?? w.state, m.intentName[w.intent] ?? w.intent)}</p>
      {w.openVersionId && w.openVersionId !== w.versionId && w.openState && (
        <p><Link href={`/weeks/${w.openVersionId}`} className={linkClass}>{m.list.openDraft(m.state[w.openState] ?? w.openState)}</Link></p>
      )}
    </li>
  );
}

/** Semanas do aluno (rota 49), da mais recente para a mais antiga, com o atalho de "Nova semana". */
export function WeekList({ athleteId }: { athleteId: string }) {
  const first = useLoad(() => fetchWeekList(athleteId));
  const [more, setMore] = useState<WeekListItem[]>([]);
  const [cursor, setCursor] = useState<string | null | undefined>(undefined);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const { state } = first;
  const data = state.status === 'ready' ? state.data : null;
  const next = cursor === undefined ? (data?.nextCursor ?? null) : cursor;

  async function loadMore() {
    if (!next || loading) return;
    setLoading(true);
    setFailed(false);
    const r = await attempt(() => fetchWeekList(athleteId, next));
    if (r.ok) { setMore((x) => [...x, ...r.data.items]); setCursor(r.data.nextCursor); } else setFailed(true);
    setLoading(false);
  }

  let body;
  switch (state.status) {
    case 'loading': body = <StateLoading />; break;
    case 'offline': body = <StateOffline />; break;
    case 'forbidden': body = <StateForbidden />; break;
    case 'revoked': body = <SessionRevoked />; break;
    case 'error': body = <StateError onRetry={() => { void first.reload(); }} />; break;
    default: {
      const items = [...state.data.items, ...more];
      body = items.length === 0 ? <StateEmpty title={m.list.empty} /> : (
        <>
          <ul aria-label={m.list.region} className="space-y-2">{items.map((w) => <Item key={w.weekId} w={w} />)}</ul>
          {next && <button type="button" disabled={loading} onClick={() => { void loadMore(); }} className={btnClass}>{m.list.loadMore}</button>}
          {failed && <p role="alert" className="text-sm font-medium text-red-800">{m.list.loadMoreError}</p>}
        </>
      );
    }
  }
  return (
    <section aria-labelledby="weeks-title" className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="weeks-title" className="text-xl font-semibold">{m.list.title}</h2>
        <Link href={`/athletes/${athleteId}/new-week`} className="inline-flex min-h-11 min-w-11 items-center rounded bg-[var(--accent)] px-4 py-2 text-[var(--accent-fg)] focus-visible:outline-2 focus-visible:outline-offset-2">{m.newButton}</Link>
      </div>
      {body}
    </section>
  );
}
