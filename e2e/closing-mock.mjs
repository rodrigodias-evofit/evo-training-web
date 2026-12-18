// Parte do servidor falso da HIST-ET-028 (fechamento): uso de IA da equipe (rota 24) e CSV da auditoria (rota 26).
// Responde no formato do contrato; src/test/mock-api.spec.ts confere isso. Só para teste.
// Dono único das rotas 24 e 26 e dos controles `/__test/closing-*`. As linhas da auditoria vêm do servidor principal (`audit()`).

const UUID_I = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const MONTH = /^[0-9]{4}-(0[1-9]|1[0-2])$/;
const DAY_MS = 86_400_000;
// Fuso da equipe falsa: America/Sao_Paulo, sem horário de verão desde 2019.
const OFFSET_MS = -3 * 3_600_000;

const validDay = (s) => { if (typeof s !== 'string' || !DAY.test(s)) return false; const t = Date.parse(`${s}T00:00:00Z`); return !Number.isNaN(t) && new Date(t).toISOString().slice(0, 10) === s; };
/** Meia-noite do dia no fuso da equipe, em milissegundos UTC. */
const dayStart = (s) => Date.parse(`${s}T00:00:00Z`) - OFFSET_MS;
const local = (iso) => new Date(Date.parse(iso) + OFFSET_MS).toISOString().replace('T', ' ').slice(0, 19); // AAAA-MM-DD HH:mm:ss
const currentMonth = () => new Date(Date.now() + OFFSET_MS).toISOString().slice(0, 7);

export const CSV_COLUMNS = ['data_hora', 'ator_id', 'ator_papel', 'acao', 'aluno_id', 'tipo_objeto', 'objeto_id', 'requisicao'];
const FORMULA = /^[=+\-@\t\r]/;
const csvCell = (v) => { let s = v ?? ''; if (FORMULA.test(s)) s = `'${s}`; return /[";\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
const csvLine = (cells) => `${cells.map(csvCell).join(';')}\r\n`;

const seedUsage = () => ({
  month: null, // null: mês corrente no fuso da equipe
  limitMicro: 10_000_000, spentMicro: 1_500_000, reservedMicro: 0,
  byKind: [
    { kind: 'week', calls: 4, succeeded: 3, failed: 1, costMicro: 1_200_000 },
    { kind: 'meal', calls: 2, succeeded: 2, failed: 0, costMicro: 300_000 },
  ],
  status: null, // status de erro forçado (500 e outros), para o teste dos estados
});

/** `deps`: `apiError`, `body`, `actions` (lista de ações da rota 25), `audit()` (linhas) e `rolesOf(id)` do servidor principal. */
export function createClosingMock(deps) {
  let usage; let csvLog;
  const reset = () => { usage = seedUsage(); csvLog = []; };
  reset();

  const json = (res, status, b) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify(b)); };
  const err = (res, status, code, message) => json(res, status, deps.apiError(code, message));
  const invalid = (res) => err(res, 400, 'VALIDATION_FAILED', 'Dados inválidos.');
  const forbidden = (res) => err(res, 403, 'FORBIDDEN', 'Você não tem permissão para fazer isto.');

  /** Controles do teste (não existem no contrato). Devolve `true` se tratou. */
  async function control(req, res, path) {
    if (req.method === 'GET' && path === '/__test/closing-csv-log') { json(res, 200, csvLog); return true; }
    if (req.method === 'POST' && path === '/__test/closing-usage') { // troca os valores da rota 24 (campos ausentes ficam como estão)
      const b = (await deps.body(req)) ?? {};
      for (const k of ['month', 'limitMicro', 'spentMicro', 'reservedMicro', 'byKind', 'status']) if (k in b) usage[k] = b[k];
      json(res, 200, { ok: true });
      return true;
    }
    return false;
  }

  function usageRoute(res, url, u) {
    if (u?.roles?.admin !== true) return forbidden(res);
    const month = url.searchParams.get('month');
    if (month !== null && !MONTH.test(month)) return invalid(res);
    if (usage.status) return err(res, usage.status, 'INTERNAL', 'Erro interno.');
    const { limitMicro, spentMicro, reservedMicro } = usage;
    return json(res, 200, {
      month: month ?? usage.month ?? currentMonth(), limitMicro, spentMicro, reservedMicro,
      warn80: limitMicro > 0 && (spentMicro + reservedMicro) * 100 >= limitMicro * 80, // mesma conta da API
      byKind: usage.byKind,
    });
  }

  function csvRoute(res, url, u) {
    if (u?.roles?.admin !== true) return forbidden(res);
    const g = (k) => url.searchParams.get(k);
    const from = g('from'); const to = g('to');
    if (!validDay(from) || !validDay(to)) return invalid(res);
    for (const k of ['actorId', 'subjectId']) if (g(k) !== null && !UUID_I.test(g(k))) return invalid(res);
    if (g('action') !== null && !deps.actions.includes(g('action'))) return invalid(res);
    const start = dayStart(from); const end = dayStart(to) + DAY_MS; // `to` inclusive
    if (end <= start) return err(res, 422, 'VALIDATION_FAILED', 'A data final não pode ser antes da inicial.');
    if ((end - start) / DAY_MS > 366) return err(res, 422, 'VALIDATION_FAILED', 'O intervalo passa de 366 dias.');
    csvLog.push({ from, to, actorId: g('actorId'), subjectId: g('subjectId'), action: g('action') });
    const rows = deps.audit()
      .filter((r) => { const t = Date.parse(r.occurredAt); return t >= start && t < end; })
      .filter((r) => (g('actorId') === null || r.actorUserId === g('actorId')) && (g('subjectId') === null || r.subjectUserId === g('subjectId')) && (g('action') === null || r.action === g('action')))
      .sort((x, y) => (x.occurredAt === y.occurredAt ? (x.id < y.id ? -1 : 1) : x.occurredAt < y.occurredAt ? -1 : 1));
    let out = `\uFEFF${csvLine(CSV_COLUMNS)}`;
    for (const r of rows) out += csvLine([local(r.occurredAt), r.actorUserId, deps.rolesOf(r.actorUserId), r.action, r.subjectUserId, r.objectType, r.objectId, 'req-mock']);
    res.writeHead(200, {
      'content-type': 'text/csv; charset=utf-8',
      'content-disposition': `attachment; filename="auditoria-${from}-${to}.csv"`,
      'cache-control': 'private, no-store',
    });
    res.end(out);
  }

  /** Rotas 24 e 26 (com sessão aberta). Devolve `true` se tratou. */
  function handle(req, res, path, url, u) {
    if (req.method !== 'GET') return false;
    if (path === '/v1/team/ai-usage') { usageRoute(res, url, u); return true; }
    if (path === '/v1/audit/export.csv') { csvRoute(res, url, u); return true; }
    return false;
  }
  return { reset, control, handle };
}
