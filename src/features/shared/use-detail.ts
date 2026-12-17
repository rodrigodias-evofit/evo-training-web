'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useSlowLoading } from '@/components/states/use-slow-loading';
import { attempt, type CallResult } from './api-call';

export type Detail<T> =
  | { status: 'loading' }
  | { status: 'ready'; data: T }
  | { status: 'forbidden' | 'notFound' | 'offline' | 'error' | 'revoked' };

type Raw<T> = { data?: T; error?: unknown; response: Response };

/** Carrega um registro e separa 403 e 404 dos outros erros. Uma resposta antiga nunca troca a mais nova. */
export function useDetail<T>(fetcher: () => Promise<Raw<T>>) {
  const [state, setState] = useState<Detail<T>>({ status: 'loading' });
  const ref = useRef(fetcher);
  const seq = useRef(0);
  useEffect(() => { ref.current = fetcher; });
  const load = useCallback(async (quiet: boolean) => {
    const mine = ++seq.current;
    const r: CallResult<T> = await attempt(() => ref.current());
    if (mine !== seq.current) return;
    if (r.ok) return setState({ status: 'ready', data: r.data });
    const failure: Detail<T> = r.offline ? { status: 'offline' } : r.status === 401 ? { status: 'revoked' } : r.status === 403 ? { status: 'forbidden' }
      : r.status === 404 ? { status: 'notFound' } : { status: 'error' };
    // Uma releitura silenciosa que falha não apaga o que a tela já mostra.
    setState((prev) => (quiet && prev.status === 'ready' && failure.status !== 'revoked' ? prev : failure));
  }, []);
  const reload = useCallback(async (quiet = false) => {
    if (!quiet) setState({ status: 'loading' });
    await load(quiet);
  }, [load]);
  useEffect(() => { void load(true); }, [load]); // o estado já nasce em "loading"; troca de aluno recria o componente (key na página)
  useEffect(() => {
    const on = () => { void reload(); };
    window.addEventListener('online', on);
    return () => window.removeEventListener('online', on);
  }, [reload]);
  const slow = useSlowLoading(state.status === 'loading');
  return { state, slow, reload };
}
