'use client';
import { StateEmpty, StateError, StateForbidden, StateLoading, StateOffline } from '@/components/states';
import { apiBrowser } from '@/api/browser';
import { LoadView, nav, SessionRevoked } from '@/features/auth';
import { useDetail } from '@/features/shared';
import { messages } from '@/lib/messages.pt-BR';
import { EMPTY_VALUES, ExerciseForm, type FormValues } from './exercise-form';
import { createExercise, valuesOf } from './exercise-save';
import { toQuery, type CatalogFilters } from './filters';
import type { ExerciseDetail } from './types';
import { useCatalogMeta } from './use-catalog-meta';

const m = messages.catalog;
const NAME_MAX = 80;

/** Valores de uma cópia: tudo igual, com o nome acrescido de " (equipe)" (cabe nos 80 caracteres). */
export function copyValues(e: ExerciseDetail): FormValues {
  const suffix = m.copySuffix;
  return { ...valuesOf(e), namePt: `${e.namePt.slice(0, NAME_MAX - suffix.length)}${suffix}` };
}

function Create({ initial, filters }: { initial: FormValues; filters: CatalogFilters }) {
  const meta = useCatalogMeta();
  const list = `/catalog${toQuery(filters)}`;
  return (
    <LoadView state={meta.state} slow={meta.slow} reload={() => { void meta.reload(); }}>
      {(md) => (
        <ExerciseForm meta={md} initial={initial} onCancel={() => nav.goTo(list)}
          onSave={async (v) => {
            const s = await createExercise(v);
            if (s.data) nav.goTo(`/catalog/${s.data.id}${toQuery(filters)}`);
            return s.result;
          }} />
      )}
    </LoadView>
  );
}

function Copy({ copyId, filters }: { copyId: string; filters: CatalogFilters }) {
  const source = useDetail(() => apiBrowser.GET('/v1/catalog/exercises/{id}', { params: { path: { id: copyId } } }));
  const { state } = source;
  switch (state.status) {
    case 'loading': return <StateLoading slow={source.slow} onRetry={() => { void source.reload(); }} />;
    case 'offline': return <StateOffline />;
    case 'forbidden': return <StateForbidden />;
    case 'revoked': return <SessionRevoked />;
    case 'error': return <StateError onRetry={() => { void source.reload(); }} />;
    case 'notFound': return <StateEmpty title={m.notFound} />;
    default: return <Create initial={copyValues(state.data)} filters={filters} />;
  }
}

/** Novo exercício da equipe; com `copyId`, parte dos campos de um exercício existente. */
export function NewExercise({ copyId, filters }: { copyId: string | null; filters: CatalogFilters }) {
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-semibold">{copyId ? m.copyTitle : m.newTitle}</h1>
      {copyId ? <Copy copyId={copyId} filters={filters} /> : <Create initial={EMPTY_VALUES} filters={filters} />}
    </div>
  );
}
