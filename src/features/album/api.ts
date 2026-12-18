import { apiBrowser } from '@/api/browser';
import type { components } from '@/api/schema';
import { leaveSession } from '@/features/auth';
import { kindsOf } from '@/features/meals';

export { bffPhotoPath, fetchPhotoBlob, fetchPhotoLink } from '@/features/meals';

export type AlbumPhoto = components['schemas']['AlbumPhotoDto'];
export type AlbumPage = components['schemas']['AlbumPage'];

/** Falha de uma leitura do álbum ou de uma foto. `kinds` traz as autorizações que faltam quando o código é CONSENT_REQUIRED. */
export type AlbumFailure = { status: number; code: string | null; offline: boolean; kinds: string[] };
export type AlbumResult<T> = { ok: true; data: T } | ({ ok: false } & AlbumFailure);

/** Autorizações que o treinador precisa para ver o álbum: (c) `album` e (d) `album_coach`. */
export const COACH_KINDS = ['album', 'album_coach'];
/** Tamanho de cada página da rota 93 (o contrato aceita até 100). */
export const ALBUM_PAGE = 50;

const codeOf = (body: unknown): string | null => {
  const c = (body as { error?: { code?: unknown } } | undefined)?.error?.code;
  return typeof c === 'string' ? c : null;
};
const offlineNow = () => typeof navigator !== 'undefined' && navigator.onLine === false;

async function run<T>(call: () => Promise<{ data?: T; error?: unknown; response: Response }>): Promise<AlbumResult<T>> {
  try {
    const r = await call();
    if (r.response.status === 401) leaveSession(r.error);
    if (r.response.ok && r.data !== undefined) return { ok: true, data: r.data };
    return { ok: false, status: r.response.status, code: codeOf(r.error), offline: false, kinds: kindsOf(r.error) };
  } catch {
    return { ok: false, status: 0, code: null, offline: offlineNow(), kinds: [] };
  }
}

/** Rota 93: uma página do álbum do aluno (só os dados da foto, sem imagem e sem link), do dia mais novo para o mais antigo. */
export const fetchAlbum = (athleteId: string, cursor?: string) =>
  run(() => apiBrowser.GET('/v1/athletes/{athleteId}/album', {
    params: { path: { athleteId }, query: cursor ? { limit: ALBUM_PAGE, cursor } : { limit: ALBUM_PAGE } },
  }));
