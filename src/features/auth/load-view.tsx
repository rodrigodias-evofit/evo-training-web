'use client';
import type { ReactNode } from 'react';
import { StateError, StateForbidden, StateLoading, StateOffline } from '@/components/states';
import { SessionRevoked } from './session-revoked';
import type { Loaded } from './load-state';

/** Mostra o estado de carga, falha ou o conteúdo pronto. O vazio fica com quem chama. */
export function LoadView<T>(p: { state: Loaded<T>; slow: boolean; reload: () => void; children: (data: T) => ReactNode }) {
  const { state } = p;
  switch (state.status) {
    case 'loading': return <StateLoading slow={p.slow} onRetry={p.reload} />;
    case 'offline': return <StateOffline />;
    case 'forbidden': return <StateForbidden />;
    case 'revoked': return <SessionRevoked />;
    case 'error': return <StateError onRetry={p.reload} />;
    default: return <>{p.children(state.data)}</>;
  }
}
