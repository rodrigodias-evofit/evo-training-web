'use client';
import { useEffect, useMemo, useState } from 'react';
import { StateEmpty } from '@/components/states';
import { apiBrowser } from '@/api/browser';
import type { components } from '@/api/schema';
import { LoadView } from '@/features/auth';
import { ResponsiveTable, btnClass, fieldClass, selectClass, useCursorList, useTeamUsers, type Column } from '@/features/shared';
import { formatDate, formatTime } from '@/lib/format';
import { messages } from '@/lib/messages.pt-BR';
import { AuditCsvButton } from './audit-csv-button'; // HIST-ET-028
import { AUDIT_ACTIONS, filtersToSearch, periodProblem, periodRange, type Filters } from './filters';
import { metaText, type MetaContext } from './meta-text';

type Item = components['schemas']['AuditItem'];
const m = messages.audit;

const actionLabel = (a: string) => m.action[a] ?? a; // sem rótulo: o código

function useNames() {
  const users = useTeamUsers({});
  const loaded = users.state.status === 'ready';
  const ctx = useMemo<MetaContext>(() => {
    const byId = new Map((users.state.status === 'ready' ? users.state.users : []).map((u) => [u.id, u.name]));
    return { userName: (id) => (id === null ? m.removedUser : (byId.get(id) ?? (loaded ? m.removedUser : m.unknownUser))) };
  }, [users.state, loaded]);
  return { users, ctx, loaded };
}

function List({ filters, ctx }: { filters: Filters; ctx: MetaContext }) {
  const range = periodRange(filters.from, filters.to);
  const list = useCursorList<Item>((cursor) => apiBrowser.GET('/v1/team/audit', {
    params: {
      query: {
        ...(filters.action ? { action: filters.action } : {}), ...(filters.actor ? { actorId: filters.actor } : {}),
        ...range, ...(cursor ? { cursor } : {}), limit: 50,
      },
    },
  }));
  const columns: Column<Item>[] = [
    { key: 'when', label: m.cols.when, cell: (a) => `${formatDate(a.occurredAt)} ${formatTime(a.occurredAt)}` },
    { key: 'action', label: m.cols.action, cell: (a) => actionLabel(a.action) },
    { key: 'who', label: m.cols.who, cell: (a) => a.actorName ?? (a.actorUserId ? m.removedUser : m.system) },
    { key: 'about', label: m.cols.about, cell: (a) => a.subjectName ?? (a.subjectUserId ? m.removedUser : m.dash) },
    { key: 'detail', label: m.cols.detail, cell: (a) => metaText(a.action, a.meta, ctx) || m.dash },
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

/** Consulta da auditoria da equipe. Os filtros ficam no endereço e o período em dias vira intervalo no horário de Brasília. */
export function AuditLog({ initial }: { initial: Filters }) {
  const [filters, setFilters] = useState<Filters>(initial);
  const { users, ctx, loaded } = useNames();
  const people = users.state.status === 'ready' ? users.state.users : [];
  const problem = periodProblem(filters.from, filters.to);
  const set = (patch: Partial<Filters>) => setFilters((f) => ({ ...f, ...patch }));

  useEffect(() => { window.history.replaceState(window.history.state, '', `${window.location.pathname}${filtersToSearch(filters)}`); }, [filters]);

  return (
    <div className="space-y-4">
      <form role="search" aria-label={m.filters} onSubmit={(e) => e.preventDefault()} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div>
          <label htmlFor="audit-action" className="block text-sm font-medium">{m.actionField}</label>
          <select id="audit-action" className={selectClass} value={filters.action} onChange={(e) => set({ action: e.target.value as Filters['action'] })}>
            <option value="">{m.all}</option>
            {AUDIT_ACTIONS.map((a) => <option key={a} value={a}>{actionLabel(a)}</option>)}
          </select>
        </div>
        <div>
          <label htmlFor="audit-actor" className="block text-sm font-medium">{m.actor}</label>
          <select id="audit-actor" className={selectClass} value={filters.actor} onChange={(e) => set({ actor: e.target.value })}>
            <option value="">{m.all}</option>
            {filters.actor && loaded && !people.some((u) => u.id === filters.actor) && <option value={filters.actor}>{m.removedUser}</option>}
            {filters.actor && !loaded && <option value={filters.actor}>{m.unknownUser}</option>}
            {people.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
          </select>
        </div>
        <div>
          <label htmlFor="audit-from" className="block text-sm font-medium">{m.from}</label>
          <input id="audit-from" type="date" className={fieldClass} value={filters.from} max={filters.to || undefined} onChange={(e) => set({ from: e.target.value })} />
        </div>
        <div>
          <label htmlFor="audit-to" className="block text-sm font-medium">{m.to}</label>
          <input id="audit-to" type="date" className={fieldClass} value={filters.to} min={filters.from || undefined} onChange={(e) => set({ to: e.target.value })} />
        </div>
      </form>
      <AuditCsvButton key={filtersToSearch(filters)} filters={filters} />
      {problem
        ? <p role="alert" className="text-sm font-medium text-red-800">{problem === 'order' ? m.periodOrder : m.periodRejected}</p>
        : <List key={`${filters.action}|${filters.actor}|${filters.from}|${filters.to}`} filters={filters} ctx={ctx} />}
    </div>
  );
}
