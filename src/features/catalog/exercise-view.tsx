'use client';
import { useState } from 'react';
import { apiBrowser } from '@/api/browser';
import { LoadView } from '@/features/auth';
import { attempt, btnClass, errorClass } from '@/features/shared';
import { messages } from '@/lib/messages.pt-BR';
import { catalogErrorText } from './catalog-error';
import { ExerciseForm } from './exercise-form';
import { updateExercise, valuesOf } from './exercise-save';
import { toQuery, type CatalogFilters } from './filters';
import { SubstitutesEditor } from './substitutes-editor';
import { ScopeTags } from './tags';
import { nameOf, type ExerciseDetail } from './types';
import { useCatalogMeta } from './use-catalog-meta';
import { videoUrl } from './video-query';

const m = messages.catalog;
type Mode = 'view' | 'edit' | 'substitutes' | 'archive';
const linkBtn = `${btnClass} inline-flex items-center`;

/** Exercício confirmado pela API. `onConfirmed` recebe só o que a API devolveu; a tela nunca antecipa o resultado. */
export function ExerciseView({ exercise, filters, onConfirmed }: { exercise: ExerciseDetail; filters: CatalogFilters; onConfirmed: (e: ExerciseDetail) => void }) {
  const meta = useCatalogMeta();
  const data = meta.state.status === 'ready' ? meta.state.data : undefined;
  const [mode, setMode] = useState<Mode>('view');
  const [message, setMessage] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const own = exercise.scope === 'team';
  const back = () => { setMode('view'); setProblem(null); };

  async function archive() {
    setBusy(true);
    setProblem(null);
    const r = await attempt(() => apiBrowser.DELETE('/v1/catalog/exercises/{id}', { params: { path: { id: exercise.id } } }), undefined);
    if (r.ok) {
      const again = await attempt(() => apiBrowser.GET('/v1/catalog/exercises/{id}', { params: { path: { id: exercise.id } } })); // lê o estado confirmado
      onConfirmed(again.ok ? again.data : { ...exercise, archived: true }); // o 204 já confirma o arquivo
      setMessage(m.archivedDone);
      setMode('view');
    } else setProblem(catalogErrorText(r));
    setBusy(false);
  }

  const edit = (mode === 'edit') && (
    <LoadView state={meta.state} slow={meta.slow} reload={() => { void meta.reload(); }}>
      {(md) => (
        <ExerciseForm meta={md} initial={valuesOf(exercise)} onCancel={back}
          onSave={async (v) => {
            const s = await updateExercise(exercise, v);
            if (s.data) { onConfirmed(s.data); setMessage(messages.catalog.form.saved); setMode('view'); }
            return s.result;
          }} />
      )}
    </LoadView>
  );

  return (
    <div className="space-y-6">
      <header className="space-y-2">
        <h1 className="break-words text-2xl font-semibold">{exercise.namePt}</h1>
        <ScopeTags exercise={exercise} />
      </header>
      {message && <p role="status" className="text-sm font-medium">{message}</p>}
      {mode === 'edit' ? edit : (
        <>
          <dl className="grid gap-x-6 gap-y-2 sm:grid-cols-[max-content_1fr]">
            <dt className="font-medium">{m.cols.pattern}</dt><dd>{nameOf(data?.patterns, exercise.patternCode)}</dd>
            <dt className="font-medium">{m.cols.kind}</dt><dd>{m.kindName[exercise.kind]}</dd>
            <dt className="font-medium">{m.technique}</dt><dd>{exercise.isTechnique ? m.yes : m.no}</dd>
            <dt className="font-medium">{m.highImpact}</dt><dd>{exercise.highImpact ? m.yes : m.no}</dd>
            <dt className="font-medium">{m.regions}</dt><dd>{exercise.stressRegions.map((r) => m.region[r]).join(', ')}</dd>
            <dt className="font-medium">{m.form.equipmentLegend}</dt>
            <dd>{exercise.equipment.length ? exercise.equipment.map((c) => nameOf(data?.equipment, c)).join(', ') : m.noEquipment}</dd>
            <dt className="font-medium">{m.videoQuery}</dt><dd className="break-words">{exercise.videoQuery}</dd>
          </dl>
          <p>
            <a href={videoUrl(exercise.videoQuery)} target="_blank" rel="noopener noreferrer" className={linkBtn}>
              {m.watch}<span className="sr-only"> {m.newTab}</span>
            </a>
          </p>
          <section aria-labelledby="substitutes-title" className="space-y-2">
            <h2 id="substitutes-title" className="text-lg font-semibold">{m.substitutesTitle}</h2>
            {mode === 'substitutes' ? (
              <SubstitutesEditor exercise={exercise} meta={data} onCancel={back}
                onSaved={(substitutes) => { onConfirmed({ ...exercise, substitutes }); setMessage(m.substitutesSaved); setMode('view'); }} />
            ) : exercise.substitutes.length === 0 ? <p>{m.substitutesNone}</p> : (
              <ul className="space-y-1">
                {exercise.substitutes.map((s) => (
                  <li key={s.missingEquipmentCode}>
                    {m.substituteLine(nameOf(data?.equipment, s.missingEquipmentCode))}:{' '}
                    <a href={`/catalog/${s.substitute.id}${toQuery(filters)}`} className="underline focus-visible:outline-2 focus-visible:outline-offset-2">{s.substitute.namePt}</a>
                  </li>
                ))}
              </ul>
            )}
          </section>
          {problem && <p role="alert" className={errorClass}>{problem}</p>}
          {!own ? (
            <div className="space-y-3">
              <p>{m.baseNote}</p>
              <a href={`/catalog/new${toQuery(filters, { copy: exercise.id })}`} className={linkBtn}>{m.copy}</a>
            </div>
          ) : mode === 'archive' ? (
            <div role="alertdialog" aria-label={m.archive} className="space-y-3 rounded border border-gray-500 p-3">
              <p>{m.archiveAsk(exercise.namePt)}</p>
              <div className="flex flex-wrap gap-3">
                <button type="button" className={btnClass} disabled={busy} onClick={() => { void archive(); }}>{m.archiveYes}</button>
                <button type="button" className={btnClass} disabled={busy} onClick={back}>{m.cancel}</button>
              </div>
            </div>
          ) : mode === 'view' && (
            <div className="flex flex-wrap gap-3">
              <button type="button" className={btnClass} onClick={() => { setMessage(null); setMode('edit'); }}>{m.edit}</button>
              {exercise.equipment.length > 0 && <button type="button" className={btnClass} onClick={() => { setMessage(null); setMode('substitutes'); }}>{m.editSubstitutes}</button>}
              {!exercise.archived && <button type="button" className={btnClass} onClick={() => { setMessage(null); setMode('archive'); }}>{m.archive}</button>}
            </div>
          )}
        </>
      )}
    </div>
  );
}
