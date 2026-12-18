'use client';
import { useState } from 'react';
import { StateEmpty } from '@/components/states';
import { apiBrowser } from '@/api/browser';
import { LoadView } from '@/features/auth';
import { ResponsiveTable, btnClass, selectClass, useCursorList, type Column } from '@/features/shared';
import { formatDate } from '@/lib/format';
import { messages } from '@/lib/messages.pt-BR';
import { paths, useWodMeta, type WodListItem } from './api';

const m = messages.wods;
type StateFilter = '' | 'draft' | 'published' | 'archived';
const linkClass = 'inline-flex min-h-11 items-center font-medium underline focus-visible:outline-2 focus-visible:outline-offset-2';

/** Uma lista por filtro: ao trocar a chave ela nasce de novo, e uma resposta antiga não alcança a nova. */
function List({ state, labels }: { state: StateFilter; labels: Map<string, string> }) {
  const list = useCursorList<WodListItem>((cursor) => apiBrowser.GET('/v1/wods', { params: { query: { ...(state ? { state } : {}), ...(cursor ? { cursor } : {}), limit: 50 } } }));
  const columns: Column<WodListItem>[] = [
    { key: 'title', label: m.cols.title, cell: (w) => <a href={`/wods/${w.id}`} className={linkClass}>{w.title}</a> },
    { key: 'format', label: m.cols.format, cell: (w) => labels.get(w.format) ?? w.format },
    { key: 'state', label: m.cols.state, cell: (w) => m.state[w.state] ?? w.state },
    { key: 'cohort', label: m.cols.cohort, cell: (w) => w.cohortName ?? m.wholeTeam },
    { key: 'updated', label: m.cols.updated, cell: (w) => formatDate(w.updatedAt) },
  ];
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

/** Lista de WOD da equipe, com filtro de estado. Quem decide quem vê é a API (só treinador). */
export function WodList() {
  const [state, setState] = useState<StateFilter>('');
  const meta = useWodMeta();
  const labels = new Map(meta.state.status === 'ready' ? meta.state.data.formats.map((f) => [f.code, f.labelPt] as const) : []);
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="sm:w-60">
          <label htmlFor="wod-state" className="block text-sm font-medium">{m.filterState}</label>
          <select id="wod-state" className={selectClass} value={state} onChange={(e) => setState(e.target.value as StateFilter)}>
            <option value="">{m.all}</option>
            {(['draft', 'published', 'archived'] as const).map((s) => <option key={s} value={s}>{m.state[s]}</option>)}
          </select>
        </div>
        <a href={paths.newWod} className={`${btnClass} inline-flex items-center`}>{m.newButton}</a>
      </div>
      <List key={state} state={state} labels={labels} />
    </div>
  );
}
