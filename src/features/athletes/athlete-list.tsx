'use client';
import Link from 'next/link';
import { ChevronRight, Plus, Search } from 'lucide-react';
import { useState } from 'react';
import { StateEmpty } from '@/components/states';
import { apiBrowser } from '@/api/browser';
import type { components } from '@/api/schema';
import { LoadView } from '@/features/auth';
import { ResponsiveTable, btnClass, fieldClass, selectClass, useCursorList, useDebounced, type Column } from '@/features/shared';
import { messages } from '@/lib/messages.pt-BR';

type Athlete = components['schemas']['AthleteListItem'];
type Status = 'active' | 'disabled';
const m = messages.athletes;
export const SEARCH_DELAY_MS = 300;

const columns: Column<Athlete>[] = [
  {
    key: 'name', label: m.cols.name,
    cell: (a) => (
      <a href={`/athletes/${a.id}`} className="gg-athlete">
        <span aria-hidden data-initial={a.name.trim().charAt(0)} />
        {a.name}
        <ChevronRight size={16} aria-hidden />
      </a>
    ),
  },
  { key: 'email', label: m.cols.email, cell: (a) => a.email, breakAll: true },
  { key: 'coach', label: m.cols.coach, cell: (a) => a.coach?.name ?? m.noCoach },
];

const planningColumns: Column<Athlete>[] = [
  ...columns,
  {
    key: 'workout', label: messages.weekRequest.workout,
    cell: (a) => (
      <Link className="gg-secondary" prefetch={false} href={`/athletes/${a.id}/new-week`}>
        <Plus size={16} aria-hidden />{messages.weekRequest.createWorkout}
        <span className="sr-only">{messages.weekRequest.forAthlete(a.name)}</span>
      </Link>
    ),
  },
];

/** Uma lista por busca e filtro: ao trocar a chave ela nasce de novo, e uma resposta antiga não alcança a nova. */
function List({ q, status, canPlan }: { q: string; status: Status; canPlan: boolean }) {
  const list = useCursorList<Athlete>((cursor) => apiBrowser.GET('/v1/athletes', {
    params: { query: { status, ...(q ? { q } : {}), ...(cursor ? { cursor } : {}), limit: 50 } },
  }));
  return (
    <LoadView state={list.state} slow={list.slow} reload={() => { void list.reload(); }}>
      {() => (
        <div className="space-y-4">
          {list.items.length === 0 ? <StateEmpty title={m.empty} /> : <ResponsiveTable label={m.list} rows={list.items} columns={canPlan && status === 'active' ? planningColumns : columns} />}
          {list.moreFailed && <p role="alert" className="text-sm gg-error">{m.loadMoreError}</p>}
          {list.hasMore && <button type="button" className={btnClass} disabled={list.loadingMore} onClick={() => { void list.loadMore(); }}>{m.loadMore}</button>}
        </div>
      )}
    </LoadView>
  );
}

/** Lista de alunos com busca (300 ms de atraso) e filtro de estado. Quem decide o que cada papel vê é a API. */
export function AthleteList({ canPlan = false }: { canPlan?: boolean }) {
  const [text, setText] = useState('');
  const [status, setStatus] = useState<Status>('active');
  const q = useDebounced(text.trim(), SEARCH_DELAY_MS);
  return (
    <div className="space-y-4">
      <form role="search" aria-label={m.filters} onSubmit={(e) => e.preventDefault()} className="gg-card grid gap-4 p-4 sm:grid-cols-[2fr_1fr]">
        <div>
          <label htmlFor="athlete-q" className="block">{m.search}</label>
          <div className="gg-search">
            <Search aria-hidden size={18} />
            <input id="athlete-q" type="search" maxLength={100} autoComplete="off" className={fieldClass} value={text} onChange={(e) => setText(e.target.value)} />
          </div>
        </div>
        <div>
          <label htmlFor="athlete-status" className="block">{m.filterStatus}</label>
          <select id="athlete-status" className={selectClass} value={status} onChange={(e) => setStatus(e.target.value as Status)}>
            {(['active', 'disabled'] as const).map((s) => <option key={s} value={s}>{m.status[s]}</option>)}
          </select>
        </div>
      </form>
      <List key={`${q}|${status}`} q={q} status={status} canPlan={canPlan} />
    </div>
  );
}
