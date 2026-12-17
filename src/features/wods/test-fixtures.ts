import { HttpResponse } from 'msw';
import type { WodMeta } from './api';
import { newBlock, newDraft, newMovement, type MovementDraft, type WodDraft } from './wod-draft';

/** Dados e respostas de exemplo para os testes de turmas e WOD (só testes importam este arquivo). */
export const B = 'http://localhost:3000/bff';
export const ID = (n: number) => `0190a000-0000-7000-8000-00000000f1${String(n).padStart(2, '0')}`;
export const WOD_ID = (n: number) => `0190a000-0000-7000-8000-b0d0${String(n).padStart(8, '0')}`;
export const COHORT_ID = (n: number) => `0190a000-0000-7000-8000-c0c0${String(n).padStart(8, '0')}`;
export const apiError = (code: string, status: number, details: unknown[] = []) =>
  HttpResponse.json({ error: { code, message: 'x', details, requestId: 'r', retryAfterSec: null } }, { status });

export const META: WodMeta = {
  equipment: [{ code: 'bike', namePt: 'Bicicleta ergométrica' }, { code: 'box', namePt: 'Caixa de salto' }],
  formats: [
    { code: 'amrap', labelPt: 'AMRAP', params: [{ name: 'minutes', min: 1, max: 90 }] },
    { code: 'for_time', labelPt: 'For Time', params: [] },
    { code: 'intervals', labelPt: 'Intervalos', params: [{ name: 'everyMin', min: 1, max: 15 }, { name: 'times', min: 2, max: 20 }] },
  ],
};

export const move = (n: number, over: Partial<MovementDraft> = {}): MovementDraft => ({ ...newMovement(), exerciseId: ID(n), exerciseName: `Exercício ${n}`, reps: '10', ...over });
/** Rascunho válido de uma só modalidade e um só movimento (formato `for_time`, sem parâmetros). */
export function draft(over: Partial<WodDraft> = {}, movements: MovementDraft[] = [move(1)]): WodDraft {
  return { ...newDraft(META.formats), title: 'Treino de teste', format: 'for_time', blocks: [{ ...newBlock(), movements }], ...over };
}

export const wod = (over: Record<string, unknown> = {}) => ({
  id: WOD_ID(1), title: 'Treino de teste', format: 'for_time', formatParams: { minutes: null, rounds: null, step: null, everyMin: null, times: null }, timeCapSec: null, modality: 'solo',
  pairSplit: null, state: 'draft', cohortId: null, cohortName: null, notes: null, publishedAt: null, authorId: ID(90), createdAt: '2026-12-16T12:00:00.000Z', updatedAt: '2026-12-16T12:00:00.000Z',
  footerSplit: null,
  blocks: [{
    id: ID(80), position: 1, title: null, description: null,
    movements: [{
      id: ID(70), position: 1, exerciseId: ID(1), exerciseName: 'Exercício 1', videoQuery: 'exercicio 1 execucao', reps: 10, durationSec: null, distanceM: null, calories: null,
      rxText: null, scaledExerciseId: null, scaledExerciseName: null, scaledText: null,
    }],
  }],
  ...over,
});
export const cohort = (n: number, over: Record<string, unknown> = {}) => ({
  id: COHORT_ID(n), name: `Turma ${n}`, memberCount: 2, members: [{ athleteId: ID(40), name: 'Aluno Um Exemplo' }, { athleteId: ID(41), name: 'Aluno Dois Exemplo' }], archivedAt: null,
  createdAt: '2026-12-10T12:00:00.000Z', ...over,
});
export const athlete = (n: number) => ({ id: ID(40 + n - 1), name: n === 1 ? 'Aluno Um Exemplo' : n === 2 ? 'Aluno Dois Exemplo' : `Aluno ${n} Exemplo`, email: `a${n}@exemplo.test`, status: 'active', coach: null });
export const page = (items: unknown[]) => HttpResponse.json({ items, nextCursor: null });
