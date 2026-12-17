import { apiBrowser } from '@/api/browser';
import type { components } from '@/api/schema';
import { attempt, type CallResult } from '@/features/shared';

type S = components['schemas'];
export type WeekVersion = S['WeekVersionDto'];
export type WeekVersionView = WeekVersion | S['AthleteWeekDto'];
export type Validation = S['ValidationDto'];
export type Violation = S['ViolationDto'];
export type Diff = S['DiffResponse'];
export type ApproveBody = S['ApproveRequest'];
export type Approved = S['ApproveResponse'];

export type Failure = { ok: false; status: number; code: string | null; offline: boolean; details: Record<string, unknown> };
export type Detailed<T> = Extract<CallResult<T>, { ok: true }> | Failure;

/** `details` do contrato é uma lista com um objeto. */
const detailsOf = (error: unknown): Record<string, unknown> => {
  const d = (error as { error?: { details?: unknown } } | undefined)?.error?.details;
  const first = Array.isArray(d) ? d[0] : null;
  return first && typeof first === 'object' ? (first as Record<string, unknown>) : {};
};

type Raw<T> = { data?: T; error?: unknown; response: Response };
/** Como `attempt`, e a falha também traz o `details` do erro. */
export async function attemptDetailed<T>(call: () => Promise<Raw<T>>, empty?: T): Promise<Detailed<T>> {
  let error: unknown;
  const r = await attempt(async () => { const x = await call(); error = x.error; return x; }, empty);
  return r.ok ? r : { ...r, details: detailsOf(error) };
}

export const fetchWeekVersion = (versionId: string) => apiBrowser.GET('/v1/week-versions/{versionId}', { params: { path: { versionId } } });
/** Rota 52 sem corpo: valida a árvore gravada. Com autorização de saúde vigente, a API grava uma leitura por chamada. */
export const fetchValidation = (versionId: string) => apiBrowser.POST('/v1/week-versions/{versionId}/validate', { params: { path: { versionId } } });
export const fetchDiff = (versionId: string) => apiBrowser.GET('/v1/week-versions/{versionId}/diff', { params: { path: { versionId } } });

export const approveWeek = (versionId: string, body: ApproveBody, key: string) =>
  attemptDetailed(() => apiBrowser.POST('/v1/week-versions/{versionId}/approve', { params: { path: { versionId }, header: { 'Idempotency-Key': key } }, body }));

export const createNewVersion = (versionId: string, key: string) =>
  attemptDetailed(() => apiBrowser.POST('/v1/week-versions/{versionId}/new-version', { params: { path: { versionId }, header: { 'Idempotency-Key': key } }, body: {} }));
