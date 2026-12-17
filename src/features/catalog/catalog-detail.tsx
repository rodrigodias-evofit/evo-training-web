'use client';
import { useState } from 'react';
import { StateEmpty, StateError, StateForbidden, StateLoading, StateOffline } from '@/components/states';
import { apiBrowser } from '@/api/browser';
import { SessionRevoked } from '@/features/auth';
import { useDetail } from '@/features/shared';
import { messages } from '@/lib/messages.pt-BR';
import { ExerciseView } from './exercise-view';
import { toQuery, type CatalogFilters } from './filters';
import type { ExerciseDetail } from './types';

const m = messages.catalog;
const linkClass = 'inline-flex min-h-11 items-center underline focus-visible:outline-2 focus-visible:outline-offset-2';

/** Detalhe de um exercício, com os seis estados de tela. `filters` só serve para o caminho de volta à lista. */
export function CatalogDetail({ id, filters }: { id: string; filters: CatalogFilters }) {
  const detail = useDetail(() => apiBrowser.GET('/v1/catalog/exercises/{id}', { params: { path: { id } } }));
  const [confirmed, setConfirmed] = useState<ExerciseDetail | null>(null);
  const { state } = detail;
  const backLink = <p><a href={`/catalog${toQuery(filters)}`} className={linkClass}>{m.back}</a></p>;
  switch (state.status) {
    case 'loading': return <StateLoading slow={detail.slow} onRetry={() => { void detail.reload(); }} />;
    case 'offline': return <StateOffline />;
    case 'forbidden': return <StateForbidden />;
    case 'revoked': return <SessionRevoked />;
    case 'error': return <StateError onRetry={() => { void detail.reload(); }} />;
    case 'notFound': return <div className="space-y-2"><StateEmpty title={m.notFound} /><div className="text-center">{backLink}</div></div>;
    default:
      return (
        <div className="space-y-4">
          {backLink}
          <ExerciseView exercise={confirmed ?? state.data} filters={filters} onConfirmed={setConfirmed} />
        </div>
      );
  }
}
