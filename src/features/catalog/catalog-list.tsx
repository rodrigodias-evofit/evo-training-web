'use client';
import { useEffect, useState } from 'react';
import { StateEmpty } from '@/components/states';
import { apiBrowser } from '@/api/browser';
import { LoadView } from '@/features/auth';
import { ResponsiveTable, btnClass, fieldClass, selectClass, useCursorList, useDebounced, type Column } from '@/features/shared';
import { messages } from '@/lib/messages.pt-BR';
import { toQuery, type CatalogFilters } from './filters';
import { ScopeTags } from './tags';
import { KINDS, nameOf, type CatalogMeta, type Exercise } from './types';
import { useCatalogMeta } from './use-catalog-meta';

const m = messages.catalog;
export const SEARCH_DELAY_MS = 300;
const linkClass = 'inline-flex min-h-11 items-center font-medium underline focus-visible:outline-2 focus-visible:outline-offset-2';

/** Uma lista por combinação de filtros: ao trocar a chave ela nasce de novo, e uma resposta antiga não alcança a nova. */
function List({ filters, meta }: { filters: CatalogFilters; meta: CatalogMeta | undefined }) {
  const list = useCursorList<Exercise>((cursor) => apiBrowser.GET('/v1/catalog/exercises', {
    params: {
      query: {
        ...(filters.q ? { q: filters.q } : {}), ...(filters.pattern ? { pattern: filters.pattern } : {}), ...(filters.kind ? { kind: filters.kind } : {}),
        ...(filters.equipment ? { equipment: filters.equipment } : {}), ...(filters.archived ? { includeArchived: 'true' as const } : {}),
        ...(cursor ? { cursor } : {}), limit: 50,
      },
    },
  }));
  const query = toQuery(filters);
  const columns: Column<Exercise>[] = [
    { key: 'name', label: m.cols.name, cell: (e) => <a href={`/catalog/${e.id}${query}`} className={linkClass}>{e.namePt}</a> },
    { key: 'pattern', label: m.cols.pattern, cell: (e) => nameOf(meta?.patterns, e.patternCode) },
    { key: 'kind', label: m.cols.kind, cell: (e) => m.kindName[e.kind] },
    { key: 'origin', label: m.cols.origin, cell: (e) => <ScopeTags exercise={e} /> },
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

/**
 * Lista do catálogo com busca (300 ms de atraso) e filtros de padrão, tipo e equipamento. Os filtros ficam no endereço
 * (sem recarregar a página), então ao voltar de um exercício a busca continua. Quem decide o que cada papel vê é a API.
 */
export function CatalogList({ initial }: { initial: CatalogFilters }) {
  const [text, setText] = useState(initial.q);
  const [pattern, setPattern] = useState(initial.pattern);
  const [kind, setKind] = useState(initial.kind);
  const [equipment, setEquipment] = useState(initial.equipment);
  const [archived, setArchived] = useState(initial.archived);
  const q = useDebounced(text.trim(), SEARCH_DELAY_MS);
  const filters: CatalogFilters = { q, pattern, kind, equipment, archived };
  const meta = useCatalogMeta();
  const data = meta.state.status === 'ready' ? meta.state.data : undefined;
  const query = toQuery(filters);
  useEffect(() => { window.history.replaceState(window.history.state, '', `${window.location.pathname}${query}`); }, [query]);

  return (
    <div className="space-y-4">
      <div className="flex justify-end">
        <a href={`/catalog/new${query}`} className={`${btnClass} inline-flex items-center`}>{m.newButton}</a>
      </div>
      <form role="search" aria-label={m.filters} onSubmit={(e) => e.preventDefault()} className="grid gap-3 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <label htmlFor="catalog-q" className="block text-sm font-medium">{m.search}</label>
          <input id="catalog-q" type="search" maxLength={80} autoComplete="off" className={fieldClass} value={text} onChange={(e) => setText(e.target.value)} />
        </div>
        <div>
          <label htmlFor="catalog-pattern" className="block text-sm font-medium">{m.pattern}</label>
          <select id="catalog-pattern" className={selectClass} value={pattern} onChange={(e) => setPattern(e.target.value)}>
            <option value="">{m.all}</option>
            {data?.patterns.map((p) => <option key={p.code} value={p.code}>{p.namePt}</option>)}
          </select>
        </div>
        <div>
          <label htmlFor="catalog-kind" className="block text-sm font-medium">{m.kind}</label>
          <select id="catalog-kind" className={selectClass} value={kind} onChange={(e) => setKind(e.target.value as CatalogFilters['kind'])}>
            <option value="">{m.all}</option>
            {KINDS.map((k) => <option key={k} value={k}>{m.kindName[k]}</option>)}
          </select>
        </div>
        <div>
          <label htmlFor="catalog-equipment" className="block text-sm font-medium">{m.equipment}</label>
          <select id="catalog-equipment" className={selectClass} value={equipment} onChange={(e) => setEquipment(e.target.value)}>
            <option value="">{m.all}</option>
            {data?.equipment.map((c) => <option key={c.code} value={c.code}>{c.namePt}</option>)}
          </select>
        </div>
        <label className="flex min-h-11 items-center gap-2 self-end text-sm font-medium">
          <input type="checkbox" className="size-5" checked={archived} onChange={(e) => setArchived(e.target.checked)} />
          {m.showArchived}
        </label>
      </form>
      <List key={query} filters={filters} meta={data} />
    </div>
  );
}
