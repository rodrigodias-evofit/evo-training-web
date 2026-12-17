import { HttpResponse } from 'msw';

/** Dados e respostas de exemplo para os testes da aprovação (só testes importam este arquivo). */
export const B = 'http://localhost:3000/bff';
export const VERSION = '0190a000-0000-7000-8000-0000000b0003';
export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
export const apiError = (code: string, status: number, details: unknown[] = []) =>
  HttpResponse.json({ error: { code, message: 'x', details, requestId: 'r', retryAfterSec: null } }, { status });
export const violation = (rule: string, title: string, over: Record<string, unknown> = {}) => ({
  rule, code: rule.startsWith('W') ? 'DELOAD_VOLUME_OFF' : 'EQUIPMENT_MISSING', severity: rule.startsWith('W') ? 'warning' : 'error', title,
  dayIndex: 2, itemId: null, exerciseName: 'Agachamento livre', suggestion: null, detail: {}, ...over,
});
export const validation = (over: Record<string, unknown> = {}) => ({
  errors: [], warnings: [], rowsPerDay: [], ok: true, pendingChangeCount: 0, restrictionConfirmRequired: false, ...over,
});
export const diff = (over: Record<string, unknown> = {}) => ({
  previousVersionId: '0190a000-0000-7000-8000-0000000b0002', baseKind: 'previous_week', previousStartDate: '2026-12-07',
  counts: { up: 1, down: 0, swapped: 1, added: 0, removed: 0, same: 3, format_order: 0 }, items: [], summaryText: '1 subiu, 1 trocado, 3 iguais.', ...over,
});
export const version = (over: Record<string, unknown> = {}) => ({
  view: 'coach', versionId: VERSION, weekId: '0190a000-0000-7000-8000-0000000b1003', athleteId: '0190a000-0000-7000-8000-0000000000d2', startDate: '2026-12-21', versionNo: 2,
  state: 'draft', intent: 'progredir', phase: 'progressao', source: 'manual', startedFrom: 'empty', methodVersion: 'method-v1', revision: 1, updatedAt: '2026-12-17T12:00:00.000Z',
  createdBy: '0190a000-0000-7000-8000-0000000000a1', approvedBy: null, approvedByName: null, approvedAt: null, publishedAt: null, deliveredAt: null, changeSummary: null,
  warningsAck: [], restrictionConfirmedAt: null, aiRequestId: null, generation: null, pdf: { status: 'none', artifactId: null, generatedAt: null }, pendingChangeCount: 0, days: [], ...over,
});
export const approved = (over: Record<string, unknown> = {}) => ({
  versionId: VERSION, weekId: '0190a000-0000-7000-8000-0000000b1003', versionNo: 2, state: 'published', publishedAt: '2026-12-17T17:30:00.000Z', approvedAt: '2026-12-17T17:30:00.000Z',
  approvedByName: 'Treinador Exemplo', changeSummary: '1 subiu, 1 trocado, 3 iguais.', warningsAck: [], pdfStatus: 'none', ...over,
});
