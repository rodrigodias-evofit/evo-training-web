'use client';
import { useEffect, useState } from 'react';
import { apiBrowser } from '@/api/browser';
import type { components } from '@/api/schema';
import { attempt } from './api-call';

export type TeamUser = components['schemas']['TeamUserItem'];
type Query = { role?: 'admin' | 'coach' | 'athlete'; status?: 'active' | 'disabled' };
type State = { status: 'loading' } | { status: 'error' } | { status: 'ready'; users: TeamUser[] };
const MAX_PAGES = 20;

/** Lê todas as páginas de `GET /v1/team/users` (100 por página) para alimentar seletores e nomes. */
export function useTeamUsers({ role, status }: Query) {
  const [state, setState] = useState<State>({ status: 'loading' });
  const [tick, setTick] = useState(0);
  useEffect(() => {
    let off = false;
    void (async () => {
      const all: TeamUser[] = [];
      let cursor: string | undefined;
      for (let i = 0; i < MAX_PAGES; i += 1) {
        const at = cursor;
        const r = await attempt(() => apiBrowser.GET('/v1/team/users', {
          params: { query: { ...(role ? { role } : {}), ...(status ? { status } : {}), ...(at ? { cursor: at } : {}), limit: 100 } },
        }));
        if (off) return;
        if (!r.ok) return setState({ status: 'error' });
        all.push(...r.data.items);
        if (!r.data.nextCursor) break;
        cursor = r.data.nextCursor;
      }
      setState({ status: 'ready', users: all });
    })();
    return () => { off = true; };
  }, [role, status, tick]);
  return { state, reload: () => { setState({ status: 'loading' }); setTick((t) => t + 1); } };
}
