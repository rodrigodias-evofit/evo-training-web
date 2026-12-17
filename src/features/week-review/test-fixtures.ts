import { HttpResponse } from 'msw';
import type { DiffResponse, Validation, Violation, WeekVersion } from './types';

/** Dados e respostas de exemplo para os testes da revisão da semana (só testes importam este arquivo). */
export const B = 'http://localhost:3000/bff';
export const VID = '0190a000-0000-7000-8000-0000000b0001';
export const apiError = (code: string, status: number, details: unknown[] = []) =>
  HttpResponse.json({ error: { code, message: 'x', details, requestId: 'r', retryAfterSec: null } }, { status });
const uid = (n: number) => `0190a000-0000-7000-8000-00000000${String(n).padStart(4, '0')}`;

export const item = (n: number, over: Record<string, unknown> = {}) => ({
  id: uid(100 + n), position: n, exerciseId: uid(200 + n), exerciseName: `Exercício ${n}`, exerciseArchived: false, videoQuery: null, sets: 3, reps: 10, perSide: false,
  durationSec: null, distanceM: null, calories: null, loadKind: 'none', loadValue: null, rpe: null, note: null, origin: 'ai', change: null, retestRecommended: false, ...over,
});
export const pendingItem = (n: number, from = 78, to = 80) =>
  item(n, { loadKind: 'pct_1rm', loadValue: to, change: { field: 'pct_1rm', from, to, state: 'pending' } });

export function version(over: Record<string, unknown> = {}, items = [item(1), item(2)]): WeekVersion {
  return {
    view: 'coach', versionId: VID, weekId: uid(1), athleteId: uid(2), startDate: '2026-12-21', versionNo: 1, state: 'draft', intent: 'progredir', phase: 'progressao', source: 'ai',
    startedFrom: 'ai', methodVersion: 'method-v1', revision: 3, updatedAt: '2026-12-17T12:00:00.000Z', createdBy: uid(3), approvedBy: null, approvedByName: null, approvedAt: null,
    publishedAt: null, deliveredAt: null, changeSummary: null, warningsAck: [], restrictionConfirmedAt: null, aiRequestId: null, generation: null,
    pdf: { status: 'none', artifactId: null, generatedAt: null }, pendingChangeCount: items.filter((i) => (i.change as { state?: string } | null)?.state === 'pending').length,
    days: [
      { dayIndex: 1, date: '2026-12-21', title: 'Força', parts: 1, blocks: [{ id: uid(50), part: 1, position: 0, kind: 'strength', title: null, format: null, formatParams: {}, description: null, items }] },
      { dayIndex: 2, date: '2026-12-22', title: null, parts: 1, blocks: [{ id: uid(51), part: 1, position: 0, kind: 'accessory', title: null, format: null, formatParams: {}, description: null, items: [item(9)] }] },
    ],
    ...over,
  } as unknown as WeekVersion;
}

export const violation = (rule: string, over: Partial<Violation> = {}): Violation => ({
  rule, code: 'PAGE_OVER_LIMIT', severity: rule.startsWith('R') ? 'error' : 'warning', title: `Título ${rule}`, dayIndex: 1, itemId: item(1).id, exerciseName: 'Exercício 1', suggestion: null, detail: {}, ...over,
}) as Violation;
export const validation = (errors: Violation[] = [], warnings: Violation[] = [], over: Partial<Validation> = {}): Validation => ({
  errors, warnings, rowsPerDay: [{ dayIndex: 1, part: 1, rows: 2, max: 13 }, { dayIndex: 2, part: 1, rows: 13, max: 13 }], ok: errors.length === 0,
  pendingChangeCount: errors.filter((e) => e.rule === 'R12').length, restrictionConfirmRequired: false, ...over,
});
export const diff = (over: Partial<DiffResponse> = {}): DiffResponse => ({
  previousVersionId: null, baseKind: 'none', previousStartDate: null, counts: { up: 1, down: 0, swapped: 0, added: 1, removed: 1, same: 0, format_order: 0 },
  items: [
    { itemId: item(1).id, dayIndex: 1, blockKind: 'strength', exerciseName: 'Exercício 1', previousExerciseName: null, category: 'up', before: null, after: null },
    { itemId: item(2).id, dayIndex: 1, blockKind: 'strength', exerciseName: 'Exercício 2', previousExerciseName: null, category: 'added', before: null, after: null },
    { itemId: null, dayIndex: 1, blockKind: 'strength', exerciseName: 'Exercício Antigo', previousExerciseName: null, category: 'removed', before: null, after: null },
  ],
  summaryText: 'Subiu: 1 · Desceu: 0 · Trocado: 0 · Adicionado: 1 · Removido: 1', ...over,
} as DiffResponse);
export const META = { methodVersion: 'method-v1', equipment: [], patterns: [], intents: [], conversions: { lbToKg: [], runEquivalents: [], rpePct: [], duToSu: 2 },
  formats: [{ code: 'amrap', labelPt: 'AMRAP', params: [{ name: 'minutes', min: 1, max: 90 }] }, { code: 'for_time', labelPt: 'For Time', params: [] }] };
