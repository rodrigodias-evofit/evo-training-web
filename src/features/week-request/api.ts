import { apiBrowser } from '@/api/browser';
import type { components } from '@/api/schema';
import { attempt, type CallResult } from '@/features/shared';

type S = components['schemas'];
export type Intent = S['CreateWeekRequest']['intent'];
export type StartedFrom = S['CreateWeekRequest']['startedFrom'];
export type CreateWeekBody = S['CreateWeekRequest'];
export type IntentOptions = S['IntentOptionsResponse'];
export type WeekVersion = S['WeekVersionDto'];
export type WeekVersionView = WeekVersion | S['AthleteWeekDto'];
export type WeekListItem = S['WeekListItem'];
export type WeekListPage = S['WeekListPage'];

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

export const fetchIntentOptions = (athleteId: string, startDate?: string) =>
  apiBrowser.GET('/v1/athletes/{athleteId}/weeks/intent-options', { params: { path: { athleteId }, query: startDate ? { startDate } : {} } });

export const createWeek = (athleteId: string, body: CreateWeekBody, key: string) =>
  attemptDetailed(() => apiBrowser.POST('/v1/athletes/{athleteId}/weeks', { params: { path: { athleteId }, header: { 'Idempotency-Key': key } }, body }));

export const fetchWeekVersion = (versionId: string) => apiBrowser.GET('/v1/week-versions/{versionId}', { params: { path: { versionId } } });

export const deleteWeekVersion = (versionId: string) => attemptDetailed(() => apiBrowser.DELETE('/v1/week-versions/{versionId}', { params: { path: { versionId } } }));

export const fetchWeekList = (athleteId: string, cursor?: string) =>
  apiBrowser.GET('/v1/athletes/{athleteId}/weeks', { params: { path: { athleteId }, query: cursor ? { cursor } : {} } });
