// Parte do servidor falso do sprint 4: PDF da semana (rotas 59 e 60), sessões do aluno e alertas de dor (rotas 65 a 68), mais a criação de nova versão (rota 57).
// Responde no formato do contrato (contract/openapi.json); src/test/mock-api.spec.ts confere isso. Só para teste.
import { randomUUID } from 'node:crypto';

const UUID_I = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const A = (n) => `0190a000-0000-7000-8000-0000000000${n}`;
const S = (n) => `0190a000-0000-7000-8000-00000000a${String(n).padStart(3, '0')}`;
const AL = (n) => `0190a000-0000-7000-8000-00000000b${String(n).padStart(3, '0')}`;
const EX_SQUAT = '0190a000-0000-7000-8000-00000000f001'; // "Agachamento costas" do catálogo falso
const EX_PUSH = '0190a000-0000-7000-8000-00000000f007'; // "Flexão de braço" do catálogo falso
const EX_NAMES = { [EX_SQUAT]: 'Agachamento costas', [EX_PUSH]: 'Flexão de braço' };
/** Versões conhecidas pelos testes. A segunda não está publicada; a terceira já tem rascunho aberto. */
export const VERSION_OK = '0190a000-0000-7000-8000-0000000a0001';
export const VERSION_DRAFT = '0190a000-0000-7000-8000-0000000a00ee';
export const VERSION_OPEN = '0190a000-0000-7000-8000-0000000a00dd';
const PDF_BYTES = Buffer.from('%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\ntrailer\n<< /Root 1 0 R >>\n%%EOF\n');

const QA_PROBLEMS = [{ code: 'LINES_OVER_LIMIT', page: 3, detail: '17 linhas; o máximo é 13', suggestion: 'O dia tem mais de 13 linhas. Corte um acessório ou divida o dia em Parte 1 e Parte 2.' }];

/** `deps`: `apiError`, `body`, `page`, `athletes()`, `links()`, `consentList(id)` do servidor principal. */
export function createS4Mock(deps) {
  let pdfs; let pdfCfg; let pdfLog; let sessions; let alerts; let failSeenNext;
  const reset = () => {
    pdfs = new Map(); pdfCfg = new Map(); pdfLog = []; failSeenNext = false;
    const set = (id, n, ex, over = {}) => ({ id: `0190a000-0000-7000-8000-${String(id * 10 + n).padStart(12, '0')}`, weekItemId: null, exerciseId: ex, setNo: n, loadKg: 60, reps: 5, rpe: 8, done: true, performedAt: '2026-12-14T15:10:00.000Z', receivedAt: '2026-12-14T16:05:00.000Z', ...over });
    sessions = [
      { id: S(1), athleteId: A('d2'), weekVersionId: '0190a000-0000-7000-8000-0000000a0010', dayIndex: 2, startedAt: '2026-12-14T15:00:00.000Z', finishedAt: '2026-12-14T16:00:00.000Z', effortRpe: 8, note: 'Cansada no fim do treino.', madeOnSupersededVersion: true, receivedAt: '2026-12-14T16:05:00.000Z',
        sets: [set(1001, 1, EX_SQUAT), set(1002, 2, EX_SQUAT, { loadKg: 62.5, done: false }), set(1003, 1, EX_PUSH, { loadKg: null, rpe: null })] },
      { id: S(2), athleteId: A('d2'), weekVersionId: '0190a000-0000-7000-8000-0000000a0011', dayIndex: 1, startedAt: '2026-12-12T15:00:00.000Z', finishedAt: null, effortRpe: null, note: null, madeOnSupersededVersion: false, receivedAt: '2026-12-12T16:00:00.000Z',
        sets: [set(2001, 1, EX_SQUAT)] },
      { id: S(3), athleteId: A('d2'), weekVersionId: '0190a000-0000-7000-8000-0000000a0011', dayIndex: 3, startedAt: '2026-12-10T15:00:00.000Z', finishedAt: '2026-12-10T16:00:00.000Z', effortRpe: 6.5, note: null, madeOnSupersededVersion: false, receivedAt: '2026-12-10T16:00:00.000Z', sets: [] },
    ];
    alerts = [
      { id: AL(1), athleteId: A('d2'), sessionId: S(1), exerciseId: EX_SQUAT, createdAt: '2026-12-14T15:30:00.000Z', seenAt: null, note: 'Dor ao descer.' },
      { id: AL(2), athleteId: A('d2'), sessionId: S(1), exerciseId: EX_PUSH, createdAt: '2026-12-14T15:20:00.000Z', seenAt: null, note: null },
      { id: AL(3), athleteId: A('d1'), sessionId: S(1), exerciseId: EX_SQUAT, createdAt: '2026-12-13T15:00:00.000Z', seenAt: null, note: 'Aparece só com a autorização em vigor.' }, // d1: texto antigo
      { id: AL(4), athleteId: A('d3'), sessionId: S(1), exerciseId: EX_SQUAT, createdAt: '2026-12-12T15:00:00.000Z', seenAt: null, note: 'Autorização revogada.' }, // d3: revogada
    ];
  };
  reset();

  const json = (res, status, body, headers = {}) => { res.writeHead(status, { 'content-type': 'application/json', ...headers }); res.end(JSON.stringify(body)); };
  const err = (res, status, code, message, details = []) => { const e = deps.apiError(code, message); e.error.details = details; json(res, status, e); };
  const isStaff = (u) => u.roles.coach === true || u.roles.admin === true;
  const forbidden = (res) => err(res, 403, 'FORBIDDEN', 'Você não tem permissão para fazer isto.');
  const notFound = (res) => err(res, 404, 'NOT_FOUND', 'Não encontramos o que você procura.');
  const invalid = (res) => err(res, 400, 'VALIDATION_FAILED', 'Dados inválidos.');
  const name = (id) => deps.athletes().find((a) => a.id === id)?.name ?? 'Aluno removido';
  const reachable = (u, athleteId) => {
    const a = deps.athletes().find((x) => x.id === athleteId);
    if (!a) return false;
    return u.roles.admin === true || deps.links().get(athleteId)?.coachId === u.id;
  };
  const healthOk = (id) => { const c = deps.consentList(id).find((x) => x.kind === 'health'); return Boolean(c) && c.state === 'granted' && !c.stale; };
  const idemKey = (req) => { const k = req.headers['idempotency-key']; return typeof k === 'string' && UUID_I.test(k) ? k : null; };

  // ---- PDF da semana ----
  const cfgOf = (id) => pdfCfg.get(id) ?? { final: 'ready', polls: 1 };
  const metaOf = (id) => {
    const p = pdfs.get(id);
    const base = { artifactId: null, status: 'none', fileName: null, pages: null, bytes: null, generatedAt: null, failureCode: null, problems: [], deliveredAt: null };
    if (!p) return base;
    if ((p.status === 'pending' || p.status === 'rendering') && p.polls <= 0) p.status = p.final; // cada consulta gasta uma volta
    else if (p.status === 'pending' || p.status === 'rendering') { p.polls -= 1; p.status = 'rendering'; }
    const m = { ...base, artifactId: p.artifactId, status: p.status };
    if (p.status === 'ready') Object.assign(m, { fileName: 'Aluno_Exemplo_Sem_3.pdf', pages: 10, bytes: PDF_BYTES.length, generatedAt: '2026-12-17T12:00:00.000Z' });
    if (p.status === 'qa_failed') Object.assign(m, { failureCode: 'PDF_QA_FAILED', problems: QA_PROBLEMS });
    if (p.status === 'failed') m.failureCode = 'PDF_RENDER_FAILED';
    return m;
  };
  function pdfRoute(req, res, versionId, url, u) {
    if (!isStaff(u)) return forbidden(res);
    if (!UUID_I.test(versionId)) return invalid(res);
    if (req.method === 'GET') {
      const meta = url.searchParams.get('meta');
      if (meta !== null && meta !== '1') return invalid(res);
      if (meta === '1') return json(res, 200, metaOf(versionId));
      const p = pdfs.get(versionId);
      if (p?.status === 'ready') { res.writeHead(200, { 'content-type': 'application/pdf', 'content-disposition': 'attachment; filename="Aluno_Exemplo_Sem_3.pdf"', 'cache-control': 'private, no-store' }); return res.end(PDF_BYTES); }
      if (p?.status === 'qa_failed') return err(res, 409, 'PDF_QA_FAILED', 'O PDF não passou na checagem de qualidade.', [{ problems: QA_PROBLEMS }]);
      return err(res, 409, 'PDF_NOT_READY', 'O PDF ainda não está pronto.');
    }
    const key = idemKey(req);
    if (!key) return err(res, 422, 'VALIDATION_FAILED', 'Alguns dados estão inválidos. Confira os campos.');
    if (versionId === VERSION_DRAFT) return err(res, 409, 'WEEK_NOT_PUBLISHED', 'A semana não está publicada.', [{ state: 'draft' }]);
    pdfLog.push({ versionId, key });
    const cur = pdfs.get(versionId);
    if (cur && (cur.status === 'pending' || cur.status === 'rendering')) return json(res, 202, { artifactId: cur.artifactId, status: cur.status });
    const cfg = cfgOf(versionId);
    const made = { artifactId: randomUUID(), status: 'pending', polls: cfg.polls, final: cfg.final };
    pdfs.set(versionId, made);
    return json(res, 202, { artifactId: made.artifactId, status: 'pending' });
  }

  // ---- Rota 57: nova versão ----
  function newVersionRoute(req, res, versionId, u) {
    if (!isStaff(u)) return forbidden(res);
    if (!UUID_I.test(versionId)) return invalid(res);
    if (!idemKey(req)) return err(res, 422, 'VALIDATION_FAILED', 'Alguns dados estão inválidos. Confira os campos.');
    if (versionId === VERSION_DRAFT) return err(res, 409, 'WEEK_NOT_PUBLISHED', 'A semana não está publicada.', [{ state: 'draft' }]);
    if (versionId === VERSION_OPEN) return err(res, 409, 'WEEK_OPEN_VERSION_EXISTS', 'A semana já tem uma versão aberta.', [{ state: 'draft' }]);
    return json(res, 201, { weekId: '0190a000-0000-7000-8000-0000000a0099', versionId: randomUUID(), versionNo: 2, revision: 1, state: 'draft' });
  }

  // ---- Sessões ----
  const listItem = (s) => ({ id: s.id, weekVersionId: s.weekVersionId, dayIndex: s.dayIndex, startedAt: s.startedAt, finishedAt: s.finishedAt, effortRpe: s.effortRpe, setsDone: s.sets.filter((x) => x.done).length, madeOnSupersededVersion: s.madeOnSupersededVersion, receivedAt: s.receivedAt });
  const detailOf = (s) => ({
    id: s.id, athleteId: s.athleteId, weekVersionId: s.weekVersionId, dayIndex: s.dayIndex, startedAt: s.startedAt, finishedAt: s.finishedAt, effortRpe: s.effortRpe, note: s.note,
    madeOnSupersededVersion: s.madeOnSupersededVersion, receivedAt: s.receivedAt, sets: s.sets.map((x) => ({ ...x, exerciseName: EX_NAMES[x.exerciseId] ?? 'Exercício' })),
  });
  function sessionsRoute(res, athleteId, url, u) {
    if (!isStaff(u)) return forbidden(res);
    if (!UUID_I.test(athleteId)) return invalid(res);
    const limit = url.searchParams.get('limit');
    if (limit !== null && !(Number(limit) >= 1 && Number(limit) <= 100)) return invalid(res);
    if (!reachable(u, athleteId)) return notFound(res);
    const rows = sessions.filter((s) => s.athleteId === athleteId).sort((x, y) => (x.receivedAt < y.receivedAt ? 1 : x.receivedAt > y.receivedAt ? -1 : 0));
    return json(res, 200, deps.page(rows, url, listItem));
  }
  function sessionRoute(res, sessionId, u) {
    if (!isStaff(u)) return forbidden(res);
    if (!UUID_I.test(sessionId)) return invalid(res);
    const s = sessions.find((x) => x.id === sessionId);
    if (!s || !reachable(u, s.athleteId)) return notFound(res);
    return json(res, 200, detailOf(s));
  }

  // ---- Alertas de dor ----
  const alertItem = (a) => ({ id: a.id, athleteId: a.athleteId, athleteName: name(a.athleteId), sessionId: a.sessionId, exerciseId: a.exerciseId, exerciseName: EX_NAMES[a.exerciseId] ?? 'Exercício', createdAt: a.createdAt, seenAt: a.seenAt, note: a.note });
  function painListRoute(res, url, u) {
    if (!isStaff(u)) return forbidden(res);
    const unseen = url.searchParams.get('unseen');
    const limit = url.searchParams.get('limit');
    if ((unseen !== null && unseen !== 'true') || (limit !== null && !(Number(limit) >= 1 && Number(limit) <= 100))) return invalid(res);
    const rows = alerts.filter((a) => (unseen === 'true' ? a.seenAt === null : true) && reachable(u, a.athleteId) && healthOk(a.athleteId)) // o aluno sem autorização em vigor fica fora, sem erro
      .sort((x, y) => (x.createdAt < y.createdAt ? 1 : -1));
    return json(res, 200, deps.page(rows, url, alertItem));
  }
  function painSeenRoute(res, alertId, u) {
    if (!isStaff(u)) return forbidden(res);
    if (!UUID_I.test(alertId)) return invalid(res);
    const a = alerts.find((x) => x.id === alertId);
    if (!a || !reachable(u, a.athleteId)) return notFound(res);
    if (failSeenNext) { failSeenNext = false; return err(res, 500, 'INTERNAL', 'Erro interno.'); }
    if (!healthOk(a.athleteId)) return err(res, 403, 'CONSENT_REQUIRED', 'Falta a autorização do aluno.', [{ kinds: ['health'] }]);
    if (a.seenAt === null) a.seenAt = new Date().toISOString(); // repetir mantém o primeiro registro
    res.writeHead(204); return res.end();
  }

  /** Controles do teste (não existem no contrato). Devolve `true` se tratou. */
  async function control(req, res, path) {
    if (!['/__test/pdf', '/__test/pdf-log', '/__test/seed-sessions', '/__test/seed-alerts', '/__test/pain-fail-next'].includes(path)) return false;
    if (req.method === 'GET' && path === '/__test/pdf-log') { json(res, 200, pdfLog); return true; }
    const b = (await deps.body(req)) ?? {};
    if (path === '/__test/pdf') { // define o desfecho do próximo pedido e, se vier `state`, o estado de agora
      const id = b.versionId ?? VERSION_OK;
      pdfCfg.set(id, { final: b.final ?? 'ready', polls: b.polls ?? 1 });
      if (b.state) pdfs.set(id, { artifactId: randomUUID(), status: b.state, polls: b.polls ?? 1, final: b.final ?? 'ready' });
    }
    if (path === '/__test/seed-sessions') { // acrescenta N sessões antigas ao aluno, uma por dia
      for (let i = 0; i < Number(b.count ?? 0); i += 1) {
        sessions.push({ id: S(100 + i), athleteId: b.athleteId ?? A('d2'), weekVersionId: '0190a000-0000-7000-8000-0000000a0011', dayIndex: (i % 7) + 1, startedAt: new Date(Date.UTC(2026, 10, 1 + (i % 28), 15)).toISOString(), finishedAt: null, effortRpe: null, note: null, madeOnSupersededVersion: false, receivedAt: new Date(Date.UTC(2026, 10, 1 + (i % 28), 16, i)).toISOString(), sets: [] });
      }
    }
    if (path === '/__test/seed-alerts') { // acrescenta N alertas do aluno, um por minuto
      for (let i = 0; i < Number(b.count ?? 0); i += 1) alerts.push({ id: AL(100 + i), athleteId: b.athleteId ?? A('d2'), sessionId: S(1), exerciseId: EX_SQUAT, createdAt: new Date(Date.UTC(2026, 10, 1, 12, i)).toISOString(), seenAt: null, note: null });
    }
    if (path === '/__test/pain-fail-next') failSeenNext = b.on !== false;
    json(res, 200, { ok: true });
    return true;
  }

  /** Rotas do contrato. Devolve `true` se tratou. */
  function handle(req, res, path, url, u) {
    let m = /^\/v1\/week-versions\/([^/]+)\/pdf$/.exec(path);
    if (m && (req.method === 'GET' || req.method === 'POST')) { pdfRoute(req, res, m[1], url, u); return true; }
    m = /^\/v1\/week-versions\/([^/]+)\/new-version$/.exec(path);
    if (m && req.method === 'POST') { newVersionRoute(req, res, m[1], u); return true; }
    m = /^\/v1\/athletes\/([^/]+)\/sessions$/.exec(path);
    if (m && req.method === 'GET') { sessionsRoute(res, m[1], url, u); return true; }
    m = /^\/v1\/sessions\/([^/]+)$/.exec(path);
    if (m && req.method === 'GET') { sessionRoute(res, m[1], u); return true; }
    if (path === '/v1/pain-alerts' && req.method === 'GET') { painListRoute(res, url, u); return true; }
    m = /^\/v1\/pain-alerts\/([^/]+)\/seen$/.exec(path);
    if (m && req.method === 'POST') { painSeenRoute(res, m[1], u); return true; }
    return false;
  }

  return { reset, control, handle };
}
