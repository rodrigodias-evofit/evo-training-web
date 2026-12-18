'use client';
import { useEffect, useState } from 'react';
import { apiBrowser } from '@/api/browser';
import type { components } from '@/api/schema';
import { useLoad } from '@/features/auth';
import { attempt as plainAttempt, errorText, type CallResult } from '@/features/shared';
import { sessionFlag } from '@/features/week-review';
import { messages } from '@/lib/messages.pt-BR';
import type { FormatInfo, Wod, WodRequest } from './wod-draft';

type Schemas = components['schemas'];
type Raw<T> = { data?: T; error?: unknown; response: Response };
/** Como `attempt`, mas avisa a trava de saída antes de a sessão encerrada levar ao login: o texto já está guardado no aparelho, então o navegador não precisa perguntar (L-108). */
const attempt = <T>(call: () => Promise<Raw<T>>): Promise<CallResult<T>> => plainAttempt(async () => {
  const r = await call();
  if (r.response.status === 401) sessionFlag.ending = true;
  return r;
});
export type Cohort = Schemas['Cohort'];
export type WodDetail = Schemas['WodDetail'];
export type Conversion = Schemas['ConversionSuggestion'];
export type WodListItem = Schemas['WodListItem'];
export type WodBoard = Schemas['WodBoard'];
export type WodMeta = { formats: FormatInfo[]; equipment: { code: string; namePt: string }[] };
export type Failure = { status: number; code: string | null; offline: boolean };

/** Endereços das telas. Os links entre telas carregam a página inteira de propósito (o nonce da CSP vale por requisição), por isso usam `<a>` e não `<Link>`. */
export const paths = { cohorts: '/cohorts', wods: '/wods', newWod: '/wods/new' } as const;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (s: string) => UUID.test(s);

/** Mensagem do WOD ou da turma para um erro do contrato; o que não for destas telas cai no texto geral. */
export function wodErrorText(r: Failure): string {
  return (!r.offline && r.code && messages.wods.errors[r.code]) || errorText(r);
}

/** Mensagem das turmas para um erro do contrato (o "não encontrado" de turma fala de aluno também). */
export function cohortErrorText(r: Failure): string {
  return (!r.offline && r.code && messages.cohorts.errors[r.code]) || errorText(r);
}

/** Formatos e faixas vêm do catálogo da API: a tela não fixa lista nem faixa. */
export function useWodMeta() {
  const load = useLoad<WodMeta>(() => apiBrowser.GET('/v1/catalog/meta'));
  // Depois da primeira carga, os formatos ficam: voltar a ter internet recarrega a lista, mas não pode fechar o editor e apagar o que a pessoa digitou.
  const [kept, setKept] = useState<WodMeta | null>(null);
  if (load.state.status === 'ready' && kept === null) setKept(load.state.data);
  return kept ? { ...load, state: { status: 'ready' as const, data: kept } } : load;
}

const MAX_PAGES = 20;

/** Todas as páginas de uma lista por cursor (turmas). Para na primeira falha. */
async function allPages<T>(fetchPage: (cursor?: string) => Promise<{ data?: { items: T[]; nextCursor: string | null }; error?: unknown; response: Response }>) {
  const all: T[] = [];
  let cursor: string | undefined;
  for (let i = 0; i < MAX_PAGES; i += 1) {
    const at = cursor;
    const r = await attempt(() => fetchPage(at));
    if (!r.ok) return r;
    all.push(...r.data.items);
    if (!r.data.nextCursor) break;
    cursor = r.data.nextCursor;
  }
  return { ok: true as const, status: 200, data: all };
}

type CohortsState = { status: 'loading' } | { status: 'error' } | { status: 'ready'; cohorts: Cohort[] };

/** Turmas ativas, para escolher a turma do WOD. Falha vira lista vazia com aviso: o WOD ainda pode ir para a equipe inteira. */
export function useActiveCohorts() {
  const [state, setState] = useState<CohortsState>({ status: 'loading' });
  useEffect(() => {
    let off = false;
    void allPages<Cohort>((cursor) => apiBrowser.GET('/v1/cohorts', { params: { query: { archived: 'false', limit: 100, ...(cursor ? { cursor } : {}) } } })).then((r) => {
      if (!off) setState(r.ok ? { status: 'ready', cohorts: r.data } : { status: 'error' });
    });
    return () => { off = true; };
  }, []);
  return state;
}

/**
 * Não existe `GET /v1/cohorts/{id}`: a turma sai das páginas da lista (ativas e depois arquivadas). Devolve no formato do cliente da API,
 * então `useDetail` separa 401, 403 e rede como nas outras telas; turma que não está em nenhuma página vira 404.
 */
export async function loadCohortRaw(id: string): Promise<{ data?: Cohort; error?: unknown; response: Response }> {
  for (const archived of ['false', 'true'] as const) {
    let cursor: string | undefined;
    for (let i = 0; i < MAX_PAGES; i += 1) {
      const r = await apiBrowser.GET('/v1/cohorts', { params: { query: { archived, limit: 100, ...(cursor ? { cursor } : {}) } } });
      if (!r.response.ok || !r.data) return { error: r.error, response: r.response };
      const hit = r.data.items.find((c) => c.id === id);
      if (hit) return { data: hit, response: r.response };
      if (!r.data.nextCursor) break;
      cursor = r.data.nextCursor;
    }
  }
  return { response: new Response(null, { status: 404 }) };
}

export type Saved = { ok: true; wod: Wod } | ({ ok: false } & Failure & { violations: { rule: string; path: string }[] });
const violationsOf = (raw: unknown): { rule: string; path: string }[] => {
  const d = (raw as { error?: { details?: unknown } } | undefined)?.error?.details;
  return Array.isArray(d) ? d.filter((x): x is { rule: string; path: string } => typeof (x as { rule?: unknown })?.rule === 'string' && typeof (x as { path?: unknown })?.path === 'string') : [];
};

/** Cria (sem id) ou troca a estrutura inteira do rascunho. As violações do servidor voltam por `rule` e `path`. */
export async function saveWod(id: string | null, body: WodRequest): Promise<Saved> {
  let raw: unknown;
  const r = await attempt(async () => {
    const x = id
      ? await apiBrowser.PUT('/v1/wods/{wodId}', { params: { path: { wodId: id } }, body })
      : await apiBrowser.POST('/v1/wods', { body });
    raw = x.error;
    return x;
  });
  return r.ok ? { ok: true, wod: r.data } : { ok: false, status: r.status, code: r.code, offline: r.offline, violations: violationsOf(raw) };
}

/** Publica com a `Idempotency-Key` que a tela guarda: o mesmo pedido repetido não publica duas vezes. */
export function publishWod(id: string, cohortId: string | null, key: string) {
  return attempt(() => apiBrowser.POST('/v1/wods/{wodId}/publish', { params: { path: { wodId: id }, header: { 'Idempotency-Key': key } }, body: { cohortId } }));
}

export const duplicateWod = (id: string) => attempt(() => apiBrowser.POST('/v1/wods/{wodId}/duplicate', { params: { path: { wodId: id } } }));
export const loadDetail = (id: string) => attempt(() => apiBrowser.GET('/v1/wods/{wodId}', { params: { path: { wodId: id } } }));
