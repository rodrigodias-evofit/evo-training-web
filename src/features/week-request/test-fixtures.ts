import { HttpResponse } from 'msw';

/** Dados e respostas de exemplo para os testes de semana (só testes importam este arquivo). */
export const B = 'http://localhost:3000/bff';
export const ATHLETE = '0190a000-0000-7000-8000-0000000000d2';
export const VERSION = '0190a000-0000-7000-8000-0000000b0003';
export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
export const apiError = (code: string, status: number, details: unknown[] = []) =>
  HttpResponse.json({ error: { code, message: 'x', details, requestId: 'r', retryAfterSec: null } }, { status });
const INTENTS = ['progredir', 'segurar', 'renovar', 'progredir_carga_volume', 'pico', 'deload', 'readaptacao'];
export const options = (over: Record<string, unknown> = {}) => ({
  startDate: '2026-12-28', today: '2026-12-17', recommended: 'segurar', reasons: ['Depois de uma semana de progressão, segure a carga.'],
  options: INTENTS.map((intent) => (intent === 'pico'
    ? { intent, allowed: false, disabledReason: 'O pico exige marca de 1RM.', disabledCode: 'NO_ONE_RM_FOR_PEAK' }
    : { intent, allowed: true, disabledReason: null, disabledCode: null })),
  previousPublished: { weekId: '0190a000-0000-7000-8000-0000000b1002', versionId: '0190a000-0000-7000-8000-0000000b0002', startDate: '2026-12-07', intent: 'progredir' },
  profileMissing: [], restrictionConfirmRequired: false, ...over,
});
export const version = (over: Record<string, unknown> = {}) => ({
  view: 'coach', versionId: VERSION, weekId: '0190a000-0000-7000-8000-0000000b1003', athleteId: ATHLETE, startDate: '2026-12-21', versionNo: 1, state: 'draft',
  intent: 'progredir', phase: 'progressao', source: 'ai', startedFrom: 'ai', methodVersion: 'method-v1', revision: 1, updatedAt: '2026-12-17T12:00:00.000Z',
  createdBy: '0190a000-0000-7000-8000-0000000000a1', approvedBy: null, approvedByName: null, approvedAt: null, publishedAt: null, deliveredAt: null, changeSummary: null,
  warningsAck: [], restrictionConfirmedAt: null, aiRequestId: '0190a000-0000-7000-8000-0000000b2003',
  generation: { status: 'running', failureCode: null, finishedAt: null }, pdf: { status: 'none', artifactId: null, generatedAt: null }, pendingChangeCount: 0, days: [], ...over,
});
export const done = (over: Record<string, unknown> = {}) => version({ generation: { status: 'succeeded', failureCode: null, finishedAt: '2026-12-17T12:01:00.000Z' }, revision: 2, ...over });
