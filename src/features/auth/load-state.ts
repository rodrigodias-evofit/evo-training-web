'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useSlowLoading } from '@/components/states/use-slow-loading';

export type Failure = 'error' | 'offline' | 'forbidden' | 'revoked';
export type Loaded<T> = { status: 'loading' } | { status: 'ready'; data: T } | { status: Failure };

/** Troca de página inteira (não passa pelo roteador). Fica isolada para o teste poder trocá-la. */
export const nav = { goTo: (url: string) => { window.location.assign(url); } };
export const loginUrl = (revoked: boolean) => `/login/expired?motivo=${revoked ? 'revogada' : 'expirada'}`;

/** Classifica uma resposta que não deu certo. */
export function classify(status: number): Failure {
  if (status === 401) return 'revoked';
  if (status === 403) return 'forbidden';
  return 'error';
}
export const classifyThrown = (): Failure => (typeof navigator !== 'undefined' && navigator.onLine === false ? 'offline' : 'error');

/** Código do erro do contrato, para separar sessão revogada de sessão vencida. */
export const errorCode = (body: unknown): string | null => {
  const e = (body as { error?: { code?: unknown } } | undefined)?.error?.code;
  return typeof e === 'string' ? e : null;
};

/** Faz a sessão inválida voltar ao login: o cookie é apagado em /login/expired. */
export function leaveSession(body: unknown) { nav.goTo(loginUrl(errorCode(body) === 'AUTH_SESSION_REVOKED')); }

type Result<T> = { data?: T; error?: unknown; response: Response };

export function useLoad<T>(fetcher: () => Promise<Result<T>>) {
  const [state, setState] = useState<Loaded<T>>({ status: 'loading' });
  const fetcherRef = useRef(fetcher);
  useEffect(() => { fetcherRef.current = fetcher; });
  const fetchOnce = useCallback(async () => {
    try {
      const r = await fetcherRef.current();
      if (r.data !== undefined && r.response.ok) return setState({ status: 'ready', data: r.data });
      const failure = classify(r.response.status);
      if (failure === 'revoked') leaveSession(r.error);
      setState({ status: failure });
    } catch {
      setState({ status: classifyThrown() });
    }
  }, []);
  const reload = useCallback(async (quiet = false) => {
    if (!quiet) setState({ status: 'loading' });
    await fetchOnce();
  }, [fetchOnce]);
  useEffect(() => { void fetchOnce(); }, [fetchOnce]); // o estado já nasce em "loading"
  useEffect(() => {
    const on = () => { void reload(); };
    window.addEventListener('online', on);
    return () => window.removeEventListener('online', on);
  }, [reload]);
  const slow = useSlowLoading(state.status === 'loading');
  return { state, reload, slow };
}
