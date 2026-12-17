'use client';
import { useState } from 'react';
import { useLoad } from '@/features/auth';
import { attempt, type CallResult } from './api-call';

type Page<T> = { items: T[]; nextCursor: string | null };
type Raw<T> = { data?: Page<T>; error?: unknown; response: Response };

/** Lista paginada por cursor. A primeira página usa os seis estados de `useLoad`; "Carregar mais" acrescenta páginas. */
export function useCursorList<T extends { id: string }>(fetchPage: (cursor?: string) => Promise<Raw<T>>) {
  const first = useLoad<Page<T>>(() => fetchPage());
  const [more, setMore] = useState<T[]>([]);
  const [cursor, setCursor] = useState<string | null | undefined>(undefined); // undefined: ainda vale o cursor da primeira página
  const [patched, setPatched] = useState<Record<string, T>>({});
  const [loadingMore, setLoadingMore] = useState(false);
  const [moreFailed, setMoreFailed] = useState(false);

  const data = first.state.status === 'ready' ? first.state.data : null;
  const next = cursor === undefined ? (data?.nextCursor ?? null) : cursor;
  const items = data ? [...data.items, ...more].map((i) => patched[i.id] ?? i) : [];

  async function loadMore() {
    if (!next || loadingMore) return;
    setLoadingMore(true);
    setMoreFailed(false);
    const r: CallResult<Page<T>> = await attempt(() => fetchPage(next));
    if (r.ok) { setMore((m) => [...m, ...r.data.items]); setCursor(r.data.nextCursor); } else setMoreFailed(true);
    setLoadingMore(false);
  }
  async function reload(quiet = false) {
    setMore([]); setCursor(undefined); setPatched({}); setMoreFailed(false);
    await first.reload(quiet);
  }
  return {
    state: first.state, slow: first.slow, items, hasMore: next !== null, loadMore, loadingMore, moreFailed,
    reload, replaceItem: (item: T) => setPatched((p) => ({ ...p, [item.id]: item })),
  };
}
