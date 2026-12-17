import type { components } from '@/api/schema';

export type Exercise = components['schemas']['Exercise'];
export type ExerciseDetail = components['schemas']['ExerciseDetail'];
export type CodeName = components['schemas']['CatalogCodeName'];
/** Só o que a tela usa de `CatalogMeta` (o cliente tipa as listas fixas como `number[]`). */
export type CatalogMeta = { equipment: CodeName[]; patterns: CodeName[] };
export type Region = Exercise['stressRegions'][number];
export type Kind = Exercise['kind'];

/** As 8 regiões do corpo que o contrato aceita (a região `other` só existe em lesão). */
export const REGIONS: readonly Region[] = ['neck', 'shoulder', 'elbow_wrist', 'upper_back', 'lower_back', 'hip', 'knee', 'ankle_foot'];
export const KINDS: readonly Kind[] = ['strength', 'gymnastics', 'cardio', 'accessory'];

/** Nome em português de um código do catálogo; sem achar, mostra o próprio código. */
export const nameOf = (list: CodeName[] | undefined, code: string): string => list?.find((c) => c.code === code)?.namePt ?? code;
