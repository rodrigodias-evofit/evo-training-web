import { apiBrowser } from '@/api/browser';
import { attempt as plainAttempt, type CallResult } from '@/features/shared';
import { sessionFlag } from './session-flag';
import type { ContentBody, ContentSaved, Decision, DecisionsResponse, DiffResponse, Validation, WeekVersion } from './types';

type Raw<T> = { data?: T; error?: unknown; response: Response };
/** Como `attempt`, mas avisa a trava de saída antes de a sessão encerrada levar ao login: o texto já está guardado no aparelho, então o navegador não precisa perguntar. */
const attempt = <T>(call: () => Promise<Raw<T>>): Promise<CallResult<T>> => plainAttempt(async () => {
  const r = await call();
  if (r.response.status === 401) sessionFlag.ending = true;
  return r;
});

/** Rota 50. A tela é do treinador; a resposta de aluno (`view: athlete`) conta como sem permissão. */
export async function getVersion(versionId: string): Promise<CallResult<WeekVersion>> {
  const r = await attempt(() => apiBrowser.GET('/v1/week-versions/{versionId}', { params: { path: { versionId } } }));
  if (r.ok && r.data.view !== 'coach') return { ok: false, status: 403, code: 'FORBIDDEN', offline: false };
  return r as CallResult<WeekVersion>;
}

/** Rota 51: troca a árvore inteira. `revision` vai em If-Match; a chave evita gravar duas vezes se a rede cair. */
export const putContent = (versionId: string, revision: number, body: ContentBody, key: string): Promise<CallResult<ContentSaved>> =>
  attempt(() => apiBrowser.PUT('/v1/week-versions/{versionId}/content', {
    params: { path: { versionId }, header: { 'If-Match': String(revision), 'Idempotency-Key': key } }, body,
  }));

/** Rota 52 sem corpo: valida a árvore gravada, sem escrever. Só ao abrir a tela e ao decidir o que mudou do outro lado (L-61). */
export const validateStored = (versionId: string): Promise<CallResult<Validation>> =>
  attempt(() => apiBrowser.POST('/v1/week-versions/{versionId}/validate', { params: { path: { versionId } }, body: {} }));

/** Rota 53. */
export const getDiff = (versionId: string): Promise<CallResult<DiffResponse>> =>
  attempt(() => apiBrowser.GET('/v1/week-versions/{versionId}/diff', { params: { path: { versionId } } }));

/** Rota 54: tudo ou nada. */
export const putDecisions = (versionId: string, revision: number, decisions: Decision[], key: string): Promise<CallResult<DecisionsResponse>> =>
  attempt(() => apiBrowser.PUT('/v1/week-versions/{versionId}/change-decisions', {
    params: { path: { versionId }, header: { 'If-Match': String(revision), 'Idempotency-Key': key } }, body: { decisions },
  }));
