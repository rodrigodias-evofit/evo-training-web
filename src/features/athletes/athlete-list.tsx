'use client';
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
    cell: (a) => <a href={`/athletes/${a.id}`} className="inline-flex min-h-11 items-center font-medium underline focus-visible:outline-2 focus-visible:outline-offset-2">{a.name}</a>,
  },
  { key: 'email', label: m.cols.email, cell: (a) => a.email, breakAll: true },
  { key: 'coach', label: m.cols.coach, cell: (a) => a.coach?.name ?? m.noCoach },
];

/** Uma lista por busca e filtro: ao trocar a chave ela nasce de novo, e uma resposta antiga não alcança a nova. */
function List({ q, status }: { q: string; status: Status }) {
  const list = useCursorList<Athlete>((cursor) => apiBrowser.GET('/v1/athletes', {
    params: { query: { status, ...(q ? { q } : {}), ...(cursor ? { cursor } : {}), limit: 50 } },
  }));
  return (
    <LoadView state={list.state} slow={list.slow} reload={() => { void list.reload(); }}>
      {() => (
        <div className="space-y-4">
          {list.items.length === 0 ? <StateEmpty title={m.empty} /> : <ResponsiveTable label={m.list} rows={list.items} columns={columns} />}
          {list.moreFailed && <p role="alert" className="text-sm font-medium text-red-800">{m.loadMoreError}</p>}
          {list.hasMore && <button type="button" className={btnClass} disabled={list.loadingMore} onClick={() => { void list.loadMore(); }}>{m.loadMore}</button>}
        </div>
      )}
    </LoadView>
  );
}

/** Lista de alunos com busca (300 ms de atraso) e filtro de estado. Quem decide o que cada papel vê é a API. */
export function AthleteList() {
  const [text, setText] = useState('');
  const [status, setStatus] = useState<Status>('active');
  const q = useDebounced(text.trim(), SEARCH_DELAY_MS);
  return (
    <div className="space-y-4">
      <form role="search" aria-label={m.filters} onSubmit={(e) => e.preventDefault()} className="grid gap-3 sm:max-w-xl sm:grid-cols-2">
        <div>
          <label htmlFor="athlete-q" className="block text-sm font-medium">{m.search}</label>
          <input id="athlete-q" type="search" maxLength={100} autoComplete="off" className={fieldClass} value={text} onChange={(e) => setText(e.target.value)} />
        </div>
        <div>
          <label htmlFor="athlete-status" className="block text-sm font-medium">{m.filterStatus}</label>
          <select id="athlete-status" className={selectClass} value={status} onChange={(e) => setStatus(e.target.value as Status)}>
            {(['active', 'disabled'] as const).map((s) => <option key={s} value={s}>{m.status[s]}</option>)}
          </select>
        </div>
      </form>
      <List key={`${q}|${status}`} q={q} status={status} />
    </div>
  );
}
