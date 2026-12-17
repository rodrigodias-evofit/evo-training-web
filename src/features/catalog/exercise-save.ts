import { apiBrowser } from '@/api/browser';
import type { components } from '@/api/schema';
import { attempt } from '@/features/shared';
import { catalogErrorText } from './catalog-error';
import type { FormValues, SaveResult } from './exercise-form';
import type { ExerciseDetail, Kind } from './types';
import { normalizeVideoQuery } from './video-query';

type Create = components['schemas']['CreateExerciseRequest'];
type Update = components['schemas']['UpdateExerciseRequest'];
export type Saved = { result: SaveResult; data?: ExerciseDetail };

const fail = (r: { status: number; code: string | null; offline: boolean }): Saved => ({ result: { kind: 'fail', code: r.code, text: catalogErrorText(r) } });
const sameSet = (a: string[], b: string[]) => a.length === b.length && a.every((x) => b.includes(x));

/** Valores iniciais de um exercício que já existe. */
export const valuesOf = (e: ExerciseDetail): FormValues => ({
  namePt: e.namePt, patternCode: e.patternCode, kind: e.kind, stressRegions: e.stressRegions, highImpact: e.highImpact, isTechnique: e.isTechnique, equipment: e.equipment, videoQuery: e.videoQuery,
});

/** POST /v1/catalog/exercises. A consulta de vídeo vai igual à prévia que a pessoa viu; quem decide se vale é a API. */
export async function createExercise(v: FormValues): Promise<Saved> {
  const body: Create = {
    namePt: v.namePt, patternCode: v.patternCode, kind: v.kind as Kind, stressRegions: v.stressRegions, highImpact: v.highImpact, isTechnique: v.isTechnique, equipment: v.equipment,
    ...(v.videoQuery.trim() ? { videoQuery: normalizeVideoQuery(v.videoQuery) } : {}),
  };
  const r = await attempt(() => apiBrowser.POST('/v1/catalog/exercises', { body }));
  return r.ok ? { result: { kind: 'ok' }, data: r.data } : fail(r);
}

/** PATCH só com os campos que mudaram. */
export async function updateExercise(current: ExerciseDetail, v: FormValues): Promise<Saved> {
  const body: Update = {};
  if (v.namePt !== current.namePt) body.namePt = v.namePt;
  if (v.patternCode !== current.patternCode) body.patternCode = v.patternCode;
  if (v.kind !== current.kind) body.kind = v.kind as Kind;
  if (!sameSet(v.stressRegions, current.stressRegions)) body.stressRegions = v.stressRegions;
  if (v.highImpact !== current.highImpact) body.highImpact = v.highImpact;
  if (v.isTechnique !== current.isTechnique) body.isTechnique = v.isTechnique;
  if (!sameSet(v.equipment, current.equipment)) body.equipment = v.equipment;
  const videoQuery = v.videoQuery.trim() === '' ? current.videoQuery : normalizeVideoQuery(v.videoQuery);
  if (videoQuery !== current.videoQuery) body.videoQuery = videoQuery;
  if (Object.keys(body).length === 0) return { result: { kind: 'nothing' } };
  const r = await attempt(() => apiBrowser.PATCH('/v1/catalog/exercises/{id}', { params: { path: { id: current.id } }, body }));
  return r.ok ? { result: { kind: 'ok' }, data: r.data } : fail(r);
}
