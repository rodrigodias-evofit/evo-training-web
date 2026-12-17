'use client';
import { useState } from 'react';
import { StateEmpty } from '@/components/states';
import { apiBrowser } from '@/api/browser';
import { LoadView } from '@/features/auth';
import { ResponsiveTable, btnClass, useCursorList, type Column } from '@/features/shared';
import { messages } from '@/lib/messages.pt-BR';
import type { Cohort } from './api';
import { CohortForm } from './cohort-form';

const m = messages.cohorts;
const linkClass = 'inline-flex min-h-11 items-center font-medium underline focus-visible:outline-2 focus-visible:outline-offset-2';

const columns: Column<Cohort>[] = [
  {
    key: 'name', label: m.cols.name,
    cell: (c) => <><a href={`/cohorts/${c.id}`} className={linkClass}>{c.name}</a>{c.archivedAt && <span className="ml-2 text-sm">({m.archivedTag})</span>}</>,
  },
  { key: 'members', label: m.cols.members, cell: (c) => m.countLine(c.memberCount) },
];

/** Uma lista por filtro: ao trocar a chave ela nasce de novo, e uma resposta antiga não alcança a nova. */
function List({ archived }: { archived: boolean }) {
  const list = useCursorList<Cohort>((cursor) => apiBrowser.GET('/v1/cohorts', { params: { query: { archived: archived ? 'true' : 'false', ...(cursor ? { cursor } : {}), limit: 50 } } }));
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

/** Lista de turmas. Só o treinador cria turma (`canEdit`); o administrador vê a lista com todos os alunos. */
export function CohortList({ canEdit }: { canEdit: boolean }) {
  const [archived, setArchived] = useState(false);
  const [creating, setCreating] = useState(false);
  const [version, setVersion] = useState(0);
  const [note, setNote] = useState<string | null>(null);
  return (
    <div className="space-y-4">
      {canEdit && !creating && <div className="flex justify-end"><button type="button" className={btnClass} onClick={() => { setCreating(true); setNote(null); }}>{m.newButton}</button></div>}
      {creating && <CohortForm onCancel={() => setCreating(false)} onCreated={() => { setCreating(false); setNote(m.created); setVersion((v) => v + 1); }} />}
      {note && <p role="status" className="text-sm font-medium">{note}</p>}
      <label className="flex min-h-11 items-center gap-2 text-sm font-medium">
        <input type="checkbox" className="size-5" checked={archived} onChange={(e) => setArchived(e.target.checked)} />
        {m.showArchived}
      </label>
      <List key={`${archived}-${version}`} archived={archived} />
    </div>
  );
}
