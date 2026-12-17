import { HttpResponse } from 'msw';

/** Dados e respostas de exemplo para os testes do catálogo (só testes importam este arquivo). */
export const B = 'http://localhost:3000/bff';
export const ID = (n: number) => `0190a000-0000-7000-8000-00000000f0${String(n).padStart(2, '0')}`;
export const apiError = (code: string, status: number, details: unknown[] = []) =>
  HttpResponse.json({ error: { code, message: 'x', details, requestId: 'r', retryAfterSec: null } }, { status });
export const META = {
  methodVersion: 'method-v1',
  equipment: [{ code: 'barbell', namePt: 'Barra' }, { code: 'dumbbell', namePt: 'Halteres' }, { code: 'box', namePt: 'Caixa de salto' }],
  patterns: [{ code: 'squat', namePt: 'Agachar' }, { code: 'hinge', namePt: 'Dobrar o quadril' }],
  formats: [], intents: [], conversions: { lbToKg: [], runEquivalents: [], rpePct: [], duToSu: 2 },
};
export const exercise = (n: number, over: Record<string, unknown> = {}) => ({
  id: ID(n), slug: `exercicio_${n}`, namePt: `Exercício ${n}`, patternCode: 'squat', kind: 'strength', isTechnique: false, highImpact: false,
  stressRegions: ['knee'], videoQuery: `exercicio ${n} execucao`, equipment: ['barbell'], scope: 'team', archived: false, ...over,
});
export const detail = (n: number, over: Record<string, unknown> = {}) => ({ ...exercise(n, over), substitutes: [] as unknown[] });
