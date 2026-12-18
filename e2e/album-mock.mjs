// Parte do servidor falso da HIST-ET-026: álbum de evolução do aluno visto pelo treinador (rota 93, só dados da foto).
// A imagem abre pelas rotas 89 e 90, que continuam com um só dono (e2e/meals-mock.mjs): este bloco só informa a foto e as
// autorizações que ela exige (`photo(id)`). Responde no formato do contrato; src/test/mock-api.spec.ts confere isso. Só para teste.
// Faixa de ids própria: fotos do álbum …000002600xxx.

const UUID_I = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const A = (n) => `0190a000-0000-7000-8000-0000000000${n}`;
export const ALBUM_PHOTO = (n) => `0190a000-0000-7000-8000-000002600${String(n).padStart(3, '0')}`;
/** Autorizações do treinador: (c) `album` e (d) `album_coach`. O próprio aluno precisa só de `album`. */
const COACH_KINDS = ['album', 'album_coach'];
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const unb64 = (c) => { try { return JSON.parse(Buffer.from(c, 'base64url').toString('utf8')); } catch { return null; } };

/** `deps`: `apiError`, `body`, `athletes()`, `links()` e `consentList(id)` do servidor principal. */
export function createAlbumMock(deps) {
  let photos; let log;
  const reset = () => {
    log = [];
    let seq = 0;
    const p = (takenOn, angle, athleteId = A('d2')) => {
      seq += 1;
      return { id: ALBUM_PHOTO(seq), athleteId, angle, takenOn, width: 1200, height: 1600, createdAt: new Date(Date.UTC(2026, 10, 1, 12, seq)).toISOString(), deleted: false };
    };
    photos = [
      p('2026-11-10', 'front'), p('2026-11-10', 'back'),
      p('2026-12-10', 'front'), p('2026-12-10', 'side'), p('2026-12-10', 'back'),
    ];
  };
  reset();

  const json = (res, status, b) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify(b)); };
  const err = (res, status, code, message, details = []) => { const e = deps.apiError(code, message); e.error.details = details; json(res, status, e); };
  const notFound = (res) => err(res, 404, 'NOT_FOUND', 'Não encontramos o que você procura.');
  const missingKinds = (athleteId, kinds) => kinds.filter((k) => { const c = deps.consentList(athleteId).find((x) => x.kind === k); return !(c && c.state === 'granted' && !c.stale); });
  const dto = (x) => ({ photoId: x.id, angle: x.angle, takenOn: x.takenOn, width: x.width, height: x.height, createdAt: x.createdAt }); // nunca link

  function listRoute(res, rawId, url, u) {
    const limitRaw = url.searchParams.get('limit');
    const limit = limitRaw === null ? 50 : Number(limitRaw);
    const cursorRaw = url.searchParams.get('cursor');
    const at = cursorRaw === null ? 0 : unb64(cursorRaw)?.at;
    if (!Number.isInteger(limit) || limit < 1 || limit > 100 || !Number.isInteger(at) || at < 0) return err(res, 400, 'VALIDATION_FAILED', 'Dados inválidos.');
    let athleteId = rawId; let kinds = COACH_KINDS;
    if (rawId === 'me') {
      if (u?.roles?.athlete !== true) return err(res, 403, 'FORBIDDEN', 'Você não tem permissão para fazer isto.');
      athleteId = u.id; kinds = ['album'];
    } else {
      if (!UUID_I.test(rawId)) return notFound(res);
      if (u?.roles?.coach !== true) return err(res, 403, 'FORBIDDEN', 'Você não tem permissão para fazer isto.'); // administrador sem papel de treinador nunca lê
      if (!deps.athletes().some((a) => a.id === athleteId) || deps.links().get(athleteId)?.coachId !== u.id) return notFound(res);
    }
    const missing = missingKinds(athleteId, kinds);
    if (missing.length) return err(res, 403, 'CONSENT_REQUIRED', 'Falta a autorização do aluno.', [{ kinds: missing }]);
    log.push({ route: 'album' });
    const list = photos.filter((x) => x.athleteId === athleteId && !x.deleted)
      .sort((x, y) => (x.takenOn === y.takenOn ? (x.createdAt < y.createdAt ? 1 : -1) : x.takenOn < y.takenOn ? 1 : -1));
    return json(res, 200, { items: list.slice(at, at + limit).map(dto), nextCursor: at + limit < list.length ? b64({ at: at + limit }) : null });
  }

  /** Foto do álbum para as rotas 89 e 90 (dono: meals-mock), com as autorizações que o treinador precisa. */
  const photo = (id) => {
    const x = photos.find((p) => p.id === id);
    return x ? { id: x.id, athleteId: x.athleteId, deleted: x.deleted, kinds: COACH_KINDS } : null;
  };

  /** Controles do teste (não existem no contrato). Devolve `true` se tratou. */
  async function control(req, res, path) {
    if (!['/__test/album-log', '/__test/album-delete', '/__test/album-clear', '/__test/album-seed'].includes(path)) return false;
    if (req.method === 'GET' && path === '/__test/album-log') { json(res, 200, log); return true; }
    const b = (await deps.body(req)) ?? {};
    if (path === '/__test/album-delete') { const x = photos.find((p) => p.id === b.photoId); if (x) x.deleted = true; }
    if (path === '/__test/album-clear') photos = photos.filter((p) => p.athleteId !== (b.athleteId ?? A('d2')));
    if (path === '/__test/album-seed') { // acrescenta N fotos de frente ao aluno d2, uma por dia a partir de 2025-01-01
      const n = Math.min(Number(b.count ?? 0), 300);
      for (let i = 0; i < n; i += 1) {
        const d = new Date(Date.UTC(2025, 0, 1 + i));
        photos.push({ id: ALBUM_PHOTO(100 + i), athleteId: A('d2'), angle: 'front', takenOn: d.toISOString().slice(0, 10), width: 1200, height: 1600, createdAt: d.toISOString(), deleted: false });
      }
    }
    json(res, 200, { ok: true });
    return true;
  }
  /** Rota 93. Devolve `true` se tratou. */
  function handle(req, res, path, url, u) {
    const m = /^\/v1\/athletes\/([^/]+)\/album$/.exec(path);
    if (m && req.method === 'GET') { listRoute(res, m[1], url, u); return true; }
    return false;
  }
  return { reset, control, handle, photo };
}
