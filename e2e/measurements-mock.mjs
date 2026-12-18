// Parte do servidor falso da HIST-ET-025: medidas corporais do aluno (rota 92). Responde no formato do contrato;
// src/test/mock-api.spec.ts confere isso. Só para teste. Dono único da rota 92 e dos controles `/__test/measurements-*`.
// Faixa de ids própria: medidas …000002500xxx.

const UUID_I = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const A = (n) => `0190a000-0000-7000-8000-0000000000${n}`;
export const MEASUREMENT = (n) => `0190a000-0000-7000-8000-000002500${String(n).padStart(3, '0')}`;

const validDay = (s) => { if (!DAY.test(s)) return false; const t = Date.parse(`${s}T00:00:00Z`); return !Number.isNaN(t) && new Date(t).toISOString().slice(0, 10) === s; };
const shift = (day, delta) => { const d = new Date(`${day}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + delta); return d.toISOString().slice(0, 10); };
const encodeCursor = (offset) => Buffer.from(JSON.stringify({ o: offset })).toString('base64url');
const decodeCursor = (s) => {
  try { const o = JSON.parse(Buffer.from(s, 'base64url').toString('utf8'))?.o; return Number.isInteger(o) && o > 0 ? o : null; } catch { return null; }
};

/** `deps`: `apiError`, `body`, `athletes()`, `links()` e `consentList(id)` do servidor principal. */
export function createMeasurementsMock(deps) {
  let rows; let log; let next;
  const reset = () => {
    log = []; next = 100;
    // Vetor da HIST-ET-025 em datas passadas: duas linhas em 01/11 (80,0 às 10h e 79,6 às 11h), cintura só em 08/11 e 15/11, coxa só em 15/11.
    const row = (n, athleteId, measuredOn, hhmm, over) => ({ id: MEASUREMENT(n), athleteId, measuredOn, weightKg: 0, waistCm: null, hipCm: null, chestCm: null, armCm: null, thighCm: null,
      rev: 1, createdAt: `${measuredOn}T${hhmm}:00.000Z`, ...over });
    rows = [
      row(1, A('d2'), '2026-11-01', '10:00', { weightKg: 80.0 }),
      row(2, A('d2'), '2026-11-01', '11:00', { weightKg: 79.6 }),
      row(3, A('d2'), '2026-11-08', '10:00', { weightKg: 78.9, waistCm: 82.0 }),
      row(4, A('d2'), '2026-11-15', '10:00', { weightKg: 78.1, waistCm: 81.0, thighCm: 55.0 }),
    ];
  };
  reset();

  const json = (res, status, b) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify(b)); };
  const err = (res, status, code, message, details = []) => { const e = deps.apiError(code, message); e.error.details = details; json(res, status, e); };
  const notFound = (res) => err(res, 404, 'NOT_FOUND', 'Não encontramos o que você procura.');
  const invalid = (res) => err(res, 400, 'VALIDATION_FAILED', 'Dados inválidos.');
  const missingKinds = (athleteId, kinds) => kinds.filter((k) => { const c = deps.consentList(athleteId).find((x) => x.kind === k); return !(c && c.state === 'granted' && !c.stale); });

  /** Quem lê. Devolve o id do aluno, ou null se o erro já foi enviado. */
  function gate(res, u, athleteId) {
    if (athleteId === 'me') {
      if (u?.roles?.athlete !== true) { notFound(res); return null; }
      const missing = missingKinds(u.id, ['health_diary']); // o próprio aluno lê só com (f) em vigor
      if (missing.length) { err(res, 403, 'CONSENT_REQUIRED', 'Falta a autorização do aluno.', [{ kinds: missing }]); return null; }
      return u.id;
    }
    if (!UUID_I.test(athleteId)) { notFound(res); return null; }
    if (u?.roles?.coach !== true) { // administrador sem papel de treinador nunca lê; aluno lendo outro aluno recebe 404
      if (u?.roles?.athlete === true) notFound(res); else err(res, 403, 'FORBIDDEN', 'Você não tem permissão para fazer isto.');
      return null;
    }
    if (!deps.athletes().some((a) => a.id === athleteId) || deps.links().get(athleteId)?.coachId !== u.id) { notFound(res); return null; }
    const missing = missingKinds(athleteId, ['health', 'health_diary']);
    if (missing.length) { err(res, 403, 'CONSENT_REQUIRED', 'Falta a autorização do aluno.', [{ kinds: missing }]); return null; }
    return athleteId;
  }

  const dto = (r) => ({ id: r.id, measuredOn: r.measuredOn, weightKg: r.weightKg, waistCm: r.waistCm, hipCm: r.hipCm, chestCm: r.chestCm, armCm: r.armCm, thighCm: r.thighCm, rev: r.rev, createdAt: r.createdAt });
  const desc = (a, b) => (a.measuredOn !== b.measuredOn ? (a.measuredOn < b.measuredOn ? 1 : -1) : a.createdAt !== b.createdAt ? (a.createdAt < b.createdAt ? 1 : -1) : a.id < b.id ? 1 : -1);

  function listRoute(res, athleteId, url, u) {
    const q = url.searchParams;
    const from = q.get('from'); const to = q.get('to'); const cursor = q.get('cursor'); const limitRaw = q.get('limit');
    const limit = limitRaw === null ? 50 : /^\d{1,3}$/.test(limitRaw) ? Number(limitRaw) : NaN;
    if (!(limit >= 1 && limit <= 100)) return invalid(res);
    if ((from !== null && !validDay(from)) || (to !== null && !validDay(to))) return invalid(res);
    const offset = cursor === null ? 0 : decodeCursor(cursor);
    if (offset === null || (cursor !== null && cursor.length > 200)) return invalid(res);
    if (from !== null && to !== null && from > to) return err(res, 422, 'VALIDATION_FAILED', 'Alguns dados estão inválidos. Confira os campos.');
    const id = gate(res, u, athleteId);
    if (id === null) return;
    log.push({ athleteId: id, limit, cursor: cursor !== null });
    const all = rows.filter((r) => r.athleteId === id && (from === null || r.measuredOn >= from) && (to === null || r.measuredOn <= to)).sort(desc);
    const items = all.slice(offset, offset + limit);
    return json(res, 200, { items: items.map(dto), nextCursor: offset + limit < all.length ? encodeCursor(offset + limit) : null });
  }

  /** Controles do teste (não existem no contrato). Devolve `true` se tratou. */
  async function control(req, res, path) {
    if (!['/__test/measurements-log', '/__test/measurements-bulk', '/__test/measurements-clear'].includes(path)) return false;
    if (req.method === 'GET' && path === '/__test/measurements-log') { json(res, 200, log); return true; }
    const b = (await deps.body(req)) ?? {};
    const athleteId = b.athleteId ?? A('d2');
    if (path === '/__test/measurements-clear') rows = rows.filter((r) => r.athleteId !== athleteId);
    if (path === '/__test/measurements-bulk') { // N medidas em dias seguidos, terminando em 2026-11-30
      const n = Number(b.count ?? 0);
      for (let i = 0; i < n; i += 1) {
        const day = shift('2026-11-30', -i);
        rows.push({ id: MEASUREMENT(next++), athleteId, measuredOn: day, weightKg: Math.round((70 + (i % 30) / 10) * 10) / 10, waistCm: null, hipCm: null, chestCm: null, armCm: null, thighCm: null, rev: 1, createdAt: `${day}T12:00:00.000Z` });
      }
    }
    json(res, 200, { ok: true });
    return true;
  }
  /** Rota 92. Devolve `true` se tratou. */
  function handle(req, res, path, url, u) {
    const m = /^\/v1\/athletes\/([^/]+)\/measurements$/.exec(path);
    if (m && req.method === 'GET') { listRoute(res, m[1], url, u); return true; }
    return false;
  }
  return { reset, control, handle };
}
