// Parte do servidor falso que responde a semana: criar, listar, ler, enviar, apagar, aprovar e nova versão (rotas 47, 48, 49, 55 a 58) e uma versão mínima da 50.
// Só para teste. Responde no formato do contrato (contract/openapi.json); src/test/mock-api.spec.ts confere isso.
import { createHash } from 'node:crypto';

const UUID_I = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const COACH = '0190a000-0000-7000-8000-0000000000a1'; // treinador do usuário falso "aluno@exemplo.test"
const ATHLETE_OK = '0190a000-0000-7000-8000-0000000000d2'; // autorização de saúde vigente
const ATHLETE_BOX = '0190a000-0000-7000-8000-0000000000d3'; // sem autorização de saúde vigente: pede a caixa de restrições
export const INTENTS = ['progredir', 'segurar', 'renovar', 'progredir_carga_volume', 'pico', 'deload', 'readaptacao'];
const WARNING_CODES = ['W01', 'W02', 'W03', 'W04', 'W05'];
const V = (n) => `0190a000-0000-7000-8000-0000000b0${String(n).padStart(3, '0')}`;
const W = (n) => `0190a000-0000-7000-8000-0000000b1${String(n).padStart(3, '0')}`;
const R = (n) => `0190a000-0000-7000-8000-0000000b2${String(n).padStart(3, '0')}`;
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const unb64 = (c) => { try { return JSON.parse(Buffer.from(c, 'base64url').toString('utf8')); } catch { return null; } };
const dayNo = (d) => Math.floor(Date.parse(`${d}T00:00:00Z`) / 86_400_000);
const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
const NOW = '2026-12-17T12:00:00.000Z';

const viol = (rule, code, severity, title, extra = {}) => ({ rule, code, severity, title, dayIndex: null, itemId: null, exerciseName: null, suggestion: null, detail: {}, ...extra });
const DIFF = {
  counts: { up: 1, down: 0, swapped: 1, added: 0, removed: 0, same: 3, format_order: 0 },
  summaryText: '1 subiu, 1 trocado, 3 iguais.\nTrocado: Agachamento costas por Agachamento goblet.',
};

/**
 * `deps`: `athletes()` e `links()` (os mapas são trocados no reset do servidor principal), `consents(athleteId)` (lista de autorizações) e
 * `profileMissing(athleteId)` (campos da ficha que faltam).
 */
export function createWeeksMock(deps) {
  let weeks; let versions; let serial; let idem; let log; let genMode; let dropNext; let aiError;
  const version = (n, weekId, over = {}) => ({
    id: V(n), weekId, no: 1, state: 'published', intent: 'progredir', phase: 'progressao', source: 'manual', startedFrom: 'empty', revision: 1,
    approvedByName: 'Treinador Exemplo', approvedAt: NOW, publishedAt: NOW, deliveredAt: null, changeSummary: 'Sem mudanças em relação à semana anterior.',
    warningsAck: [], restrictionConfirmedAt: null, aiRequestId: null, gen: null, rules: { errors: [], warnings: [], pending: 0 }, ...over,
  });
  const draft = (n, weekId, rules) => version(n, weekId, { state: 'draft', approvedByName: null, approvedAt: null, publishedAt: null, changeSummary: null, rules });
  const reset = () => {
    weeks = [
      { id: W(1), athleteId: ATHLETE_OK, startDate: '2026-11-30' }, { id: W(2), athleteId: ATHLETE_OK, startDate: '2026-12-07' }, { id: W(3), athleteId: ATHLETE_OK, startDate: '2026-12-21' },
      { id: W(4), athleteId: ATHLETE_BOX, startDate: '2026-12-21' }, { id: W(5), athleteId: ATHLETE_BOX, startDate: '2027-01-04' }, { id: W(6), athleteId: ATHLETE_BOX, startDate: '2027-01-18' },
    ];
    versions = [
      version(1, W(1)), version(2, W(2)),
      draft(3, W(3), { errors: [], warnings: [], pending: 0 }), // pronta para aprovar
      draft(4, W(4), { errors: [], pending: 0, warnings: [ // dois avisos e o aluno sem autorização de saúde
        viol('W01', 'DELOAD_VOLUME_OFF', 'warning', 'O volume do deload está fora do esperado.', { dayIndex: 2, exerciseName: 'Agachamento livre' }),
        viol('W05', 'NO_ONE_RM_MARK', 'warning', 'Há carga em percentual sem marca de 1RM.', { dayIndex: 3, exerciseName: 'Levantamento terra' }),
      ] }),
      draft(5, W(5), { warnings: [], pending: 0, errors: [viol('R05', 'EQUIPMENT_MISSING', 'error', 'Falta equipamento para este exercício.', { dayIndex: 1, exerciseName: 'Agachamento costas', suggestion: 'Troque por Agachamento goblet.' })] }),
      draft(6, W(6), { errors: [], warnings: [], pending: 2 }),
    ];
    serial = 100; idem = new Map(); log = []; genMode = { mode: 'succeed', afterPolls: 2 }; dropNext = false; aiError = null;
  };
  reset();

  const err = (status, code, message, details = []) => ({ status, body: { error: { code, message, details, requestId: 'req-mock', retryAfterSec: null } } });
  const invalid = () => err(400, 'VALIDATION_FAILED', 'Dados inválidos.');
  const notFound = () => err(404, 'NOT_FOUND', 'Não encontramos o que você procura.');
  const forbidden = () => err(403, 'FORBIDDEN', 'Você não tem permissão para fazer isto.');
  const healthOk = (athleteId) => deps.consents(athleteId).some((c) => c.kind === 'health' && c.state === 'granted' && !c.stale);
  const weekOf = (v) => weeks.find((w) => w.id === v.weekId);
  const mine = (u, athleteId) => { const a = deps.athletes().find((x) => x.id === athleteId); return Boolean(a) && deps.links().get(athleteId)?.coachId === u.id; };
  const requireCoach = (u) => (u.roles.coach ? null : forbidden());
  const pendingIds = (v) => Array.from({ length: v.rules.pending }, (_, i) => `0190a000-0000-7000-8000-0000000b3${String(Number(v.id.slice(-3)) * 10 + i).padStart(3, '0')}`);
  const errorsOf = (v) => [...v.rules.errors, ...pendingIds(v).map((id) => viol('R12', 'CHANGE_PENDING', 'error', 'Há mudança da IA sem decisão.', { itemId: id }))];
  const generation = (v) => (v.gen ? { status: v.gen.status, failureCode: v.gen.failureCode, finishedAt: v.gen.finishedAt } : null);

  const dto = (v, u) => {
    const w = weekOf(v);
    return {
      view: 'coach', versionId: v.id, weekId: v.weekId, athleteId: w.athleteId, startDate: w.startDate, versionNo: v.no, state: v.state, intent: v.intent, phase: v.phase,
      source: v.source, startedFrom: v.startedFrom, methodVersion: 'method-v1', revision: v.revision, updatedAt: NOW, createdBy: u?.id ?? COACH,
      approvedBy: v.approvedAt ? COACH : null, approvedByName: v.approvedByName, approvedAt: v.approvedAt, publishedAt: v.publishedAt, deliveredAt: v.deliveredAt,
      changeSummary: v.changeSummary, warningsAck: v.warningsAck, restrictionConfirmedAt: v.restrictionConfirmedAt, aiRequestId: v.aiRequestId, generation: generation(v),
      pdf: { status: 'none', artifactId: null, generatedAt: null }, pendingChangeCount: v.rules.pending, days: [],
    };
  };
  const previousPublished = (athleteId, startDate) => {
    const list = weeks.filter((w) => w.athleteId === athleteId && w.startDate < startDate && versions.some((v) => v.weekId === w.id && v.state === 'published')).sort((a, b) => (a.startDate < b.startDate ? 1 : -1));
    const w = list[0];
    if (!w) return null;
    const v = versions.find((x) => x.weekId === w.id && x.state === 'published');
    return { weekId: w.id, versionId: v.id, startDate: w.startDate, intent: v.intent };
  };
  const openOf = (weekId) => versions.find((v) => v.weekId === weekId && (v.state === 'draft' || v.state === 'in_review'));

  /** A IA do rascunho avança a cada leitura (rota 50): queued, running e, depois de `afterPolls` leituras, o resultado de `weeks-generation`. */
  function advance(v) {
    if (!v.gen || v.gen.status === 'succeeded' || v.gen.status === 'failed') return;
    v.gen.polls += 1;
    if (genMode.mode === 'hold') { v.gen.status = 'running'; return; }
    if (v.gen.polls < genMode.afterPolls) { v.gen.status = 'running'; return; }
    v.gen.finishedAt = new Date().toISOString();
    if (genMode.mode === 'fail') { v.gen.status = 'failed'; v.gen.failureCode = 'AI_INVALID_OUTPUT'; } else { v.gen.status = 'succeeded'; v.revision = 2; }
  }

  /** Corpo de uma rota que muda dado, com Idempotency-Key: mesma chave e mesmo pedido devolvem a resposta guardada. */
  function idempotent(req, path, b, run) {
    const key = req.headers['idempotency-key'];
    if (typeof key !== 'string' || !UUID_I.test(key)) return err(422, 'VALIDATION_FAILED', 'Alguns dados estão inválidos. Confira os campos.');
    log.push({ method: req.method, path, key });
    const hash = createHash('sha256').update(`${req.method} ${path} ${JSON.stringify(b)}`).digest('hex');
    const prior = idem.get(key);
    if (prior) return prior.hash === hash ? prior.out : err(422, 'IDEMPOTENCY_KEY_REUSED', 'Esta chave já foi usada com outro pedido.');
    const out = run();
    if (out.status < 300) idem.set(key, { hash, out });
    if (dropNext && out.status < 300) { dropNext = false; return { drop: true }; } // o pedido foi gravado e a resposta se perde
    return out;
  }

  async function control(req, path, readBody) {
    if (req.method === 'POST' && path === '/__test/weeks-generation') { const b = (await readBody()) ?? {}; genMode = { mode: b.mode ?? 'succeed', afterPolls: Number(b.afterPolls ?? 2) }; return { status: 200, body: { ok: true } }; }
    if (req.method === 'POST' && path === '/__test/weeks-drop-next') { dropNext = true; return { status: 200, body: { ok: true } }; }
    if (req.method === 'POST' && path === '/__test/weeks-ai-error') { aiError = (await readBody())?.code ?? null; return { status: 200, body: { ok: true } }; }
    if (req.method === 'GET' && path === '/__test/weeks-requests') return { status: 200, body: log };
    if (req.method === 'GET' && path === '/__test/weeks-state') return { status: 200, body: { weeks: weeks.length, versions: versions.map((v) => ({ id: v.id, weekId: v.weekId, no: v.no, state: v.state })) } };
    return null;
  }

  /** Rotas 47 a 49, 55 a 58 e a 50. Devolve `{ status, body }`, `{ drop: true }` ou null se a rota não é da semana. */
  async function handle(req, url, path, u, readBody) {
    let m = /^\/v1\/athletes\/([^/]+)\/weeks(\/intent-options)?$/.exec(path);
    if (m) {
      const [, athleteId, options] = m;
      if (!UUID_I.test(athleteId)) return invalid();
      const known = deps.athletes().some((a) => a.id === athleteId);
      if (req.method === 'GET' && options) { // rota 47
        const bad = requireCoach(u);
        if (bad) return bad;
        const given = url.searchParams.get('startDate');
        if (given !== null && !DATE_RE.test(given)) return invalid();
        if (!known || !mine(u, athleteId)) return notFound();
        const startDate = given ?? today();
        return {
          status: 200,
          body: {
            startDate, today: today(), recommended: 'progredir', reasons: ['Sem mudança de fase, a semana segue progredindo.'],
            options: INTENTS.map((intent) => (intent === 'pico'
              ? { intent, allowed: false, disabledReason: 'O pico exige marca de 1RM.', disabledCode: 'NO_ONE_RM_FOR_PEAK' }
              : { intent, allowed: true, disabledReason: null, disabledCode: null })),
            previousPublished: previousPublished(athleteId, startDate), profileMissing: deps.profileMissing(athleteId), restrictionConfirmRequired: !healthOk(athleteId),
          },
        };
      }
      if (req.method === 'GET' && !options) { // rota 49
        const bad = requireCoach(u);
        if (bad) return bad;
        const g = (k) => url.searchParams.get(k);
        const limit = g('limit') === null ? 50 : Number(g('limit'));
        const cur = g('cursor') === null ? null : unb64(g('cursor'));
        if (!Number.isInteger(limit) || limit < 1 || limit > 100 || (g('cursor') !== null && !(cur && Number.isInteger(cur.at))) || [g('from'), g('to')].some((d) => d !== null && !DATE_RE.test(d))) return invalid();
        if (g('from') !== null && g('to') !== null && g('from') > g('to')) return err(422, 'VALIDATION_FAILED', 'Alguns dados estão inválidos. Confira os campos.');
        if (!known || !mine(u, athleteId)) return notFound();
        const rows = weeks.filter((w) => w.athleteId === athleteId && (g('from') === null || w.startDate >= g('from')) && (g('to') === null || w.startDate <= g('to'))).sort((a, b) => (a.startDate < b.startDate ? 1 : -1));
        const at = cur ? cur.at : 0;
        const items = rows.slice(at, at + limit).map((w) => {
          const open = openOf(w.id);
          const shown = versions.find((v) => v.weekId === w.id && v.state === 'published') ?? open ?? versions.filter((v) => v.weekId === w.id).sort((a, b) => b.no - a.no)[0];
          return { weekId: w.id, startDate: w.startDate, versionId: shown.id, versionNo: shown.no, state: shown.state, intent: shown.intent, publishedAt: shown.publishedAt, hasOpenDraft: Boolean(open), openVersionId: open?.id ?? null, openState: open?.state ?? null };
        });
        return { status: 200, body: { items, nextCursor: at + limit < rows.length ? b64({ at: at + limit }) : null } };
      }
      if (req.method === 'POST' && !options) { // rota 48
        const bad = requireCoach(u);
        if (bad) return bad;
        const b = await readBody();
        if (!b || typeof b !== 'object' || Array.isArray(b) || Object.keys(b).some((k) => !['startDate', 'intent', 'startedFrom', 'restrictionConfirmed'].includes(k))
          || typeof b.startDate !== 'string' || !DATE_RE.test(b.startDate) || !INTENTS.includes(b.intent) || !['previous', 'ai', 'empty'].includes(b.startedFrom)
          || ('restrictionConfirmed' in b && typeof b.restrictionConfirmed !== 'boolean')) return invalid();
        if (!known || !mine(u, athleteId)) return notFound();
        return idempotent(req, path, b, () => {
          const missing = deps.profileMissing(athleteId);
          if (missing.length) return err(422, 'PROFILE_INCOMPLETE', 'A ficha do aluno está incompleta.', [{ missing }]);
          const clash = weeks.find((w) => w.athleteId === athleteId && Math.abs(dayNo(w.startDate) - dayNo(b.startDate)) < 7);
          if (clash) return err(409, 'WEEK_OVERLAP', 'Já existe uma semana a menos de 7 dias desta data.', [{ weekId: clash.id, startDate: clash.startDate }]);
          if (!healthOk(athleteId) && b.restrictionConfirmed !== true) return err(409, 'RESTRICTION_CONFIRM_REQUIRED', 'Confirme com o aluno as restrições dele para continuar.');
          if (b.intent === 'pico') return err(422, 'WEEK_RULE_VIOLATION', 'Esta intenção não é permitida agora.', [{ intent: b.intent, reason: 'NO_ONE_RM_FOR_PEAK' }]);
          const prev = previousPublished(athleteId, b.startDate);
          if (b.startedFrom === 'previous' && !prev) return err(422, 'VALIDATION_FAILED', 'Alguns dados estão inválidos. Confira os campos.', [{ field: 'startedFrom' }]);
          if (b.startedFrom === 'ai' && aiError) { const code = aiError; aiError = null; return code === 'AI_BUDGET_EXCEEDED' ? err(402, code, 'Limite de IA atingido.') : err(429, code, 'Você pediu muitas propostas. Tente de novo mais tarde.'); }
          serial += 1;
          const week = { id: W(serial), athleteId, startDate: b.startDate };
          const ai = b.startedFrom === 'ai';
          const v = draft(serial, week.id, { errors: [], warnings: [], pending: 0 });
          Object.assign(v, {
            intent: b.intent, source: ai ? 'ai' : b.startedFrom === 'previous' ? 'copy' : 'manual', startedFrom: b.startedFrom, aiRequestId: ai ? R(serial) : null,
            restrictionConfirmedAt: !healthOk(athleteId) ? NOW : null, gen: ai ? { status: 'queued', failureCode: null, finishedAt: null, polls: 0 } : null,
          });
          weeks.push(week); versions.push(v);
          return { status: 202, body: { weekId: week.id, versionId: v.id, aiRequestId: v.aiRequestId } };
        });
      }
      return null;
    }

    m = /^\/v1\/week-versions\/([^/]+)(\/submit|\/approve|\/new-version|\/validate|\/diff)?$/.exec(path);
    if (!m) return null;
    const [, versionId, action] = m;
    if (!UUID_I.test(versionId)) return invalid();
    const known = ['/submit', '/approve', '/new-version', '/validate', '/diff', undefined];
    if (!known.includes(action)) return null;
    const bad = requireCoach(u);
    if (bad) return bad;
    const v = versions.find((x) => x.id === versionId);
    if (!v || !mine(u, weekOf(v).athleteId)) return notFound();
    const editable = v.state === 'draft' || v.state === 'in_review';
    const generating = v.gen && (v.gen.status === 'queued' || v.gen.status === 'running');

    if (req.method === 'GET' && !action) { advance(v); return { status: 200, body: dto(v, u) }; } // rota 50 (mínima: sem árvore)
    if (req.method === 'DELETE' && !action) { // rota 58
      if (v.state !== 'draft') return err(409, 'WEEK_NOT_EDITABLE', 'Esta semana não pode ser alterada.', [{ state: v.state }]);
      versions = versions.filter((x) => x.id !== v.id);
      if (!versions.some((x) => x.weekId === v.weekId)) weeks = weeks.filter((w) => w.id !== v.weekId);
      return { status: 204 };
    }
    if (req.method === 'POST' && action === '/submit') { // rota 55
      if (generating) return err(409, 'WEEK_GENERATING', 'A IA ainda está montando a semana.');
      if (v.state !== 'draft') return err(409, 'WEEK_NOT_EDITABLE', 'Esta semana não pode ser alterada.', [{ state: v.state }]);
      v.state = 'in_review';
      return { status: 200, body: dto(v, u) };
    }
    if (req.method === 'POST' && action === '/new-version') { // rota 57
      const b = await readBody();
      if (b === null || typeof b !== 'object' || Array.isArray(b) || Object.keys(b).length > 0) return invalid();
      return idempotent(req, path, b, () => {
        if (v.state !== 'published') return err(409, 'WEEK_NOT_PUBLISHED', 'Só uma semana publicada pode gerar nova versão.', [{ state: v.state }]);
        const open = openOf(v.weekId);
        if (open) return err(409, 'WEEK_OPEN_VERSION_EXISTS', 'Já existe uma versão em edição desta semana.', [{ versionId: open.id, state: open.state }]);
        serial += 1;
        const next = draft(serial, v.weekId, { errors: [], warnings: [], pending: 0 });
        Object.assign(next, { no: Math.max(...versions.filter((x) => x.weekId === v.weekId).map((x) => x.no)) + 1, intent: v.intent, phase: v.phase, source: 'copy', startedFrom: 'previous' });
        versions.push(next);
        return { status: 201, body: { weekId: v.weekId, versionId: next.id, versionNo: next.no, revision: 1, state: 'draft' } };
      });
    }
    if (req.method === 'POST' && action === '/approve') { // rota 56
      const b = await readBody();
      const okBody = b && typeof b === 'object' && !Array.isArray(b) && Object.keys(b).every((k) => ['confirmedWarnings', 'restrictionConfirmed'].includes(k))
        && Array.isArray(b.confirmedWarnings) && b.confirmedWarnings.length <= 5 && new Set(b.confirmedWarnings).size === b.confirmedWarnings.length && b.confirmedWarnings.every((c) => WARNING_CODES.includes(c))
        && (!('restrictionConfirmed' in b) || typeof b.restrictionConfirmed === 'boolean');
      if (!okBody) return invalid();
      return idempotent(req, path, b, () => {
        if (!editable) return err(409, 'WEEK_NOT_EDITABLE', 'Esta semana não pode ser alterada.', [{ state: v.state }]);
        if (generating) return err(409, 'WEEK_GENERATING', 'A IA ainda está montando a semana.');
        const athleteId = weekOf(v).athleteId;
        if (!healthOk(athleteId) && !v.restrictionConfirmedAt && b.restrictionConfirmed !== true) return err(409, 'RESTRICTION_CONFIRM_REQUIRED', 'Confirme com o aluno as restrições dele para continuar.');
        if (v.rules.errors.length) return err(422, 'WEEK_RULE_VIOLATION', 'Há regras de segurança abertas. Corrija antes de aprovar.', [{ violations: v.rules.errors }]);
        if (v.rules.pending) return err(422, 'WEEK_PENDING_CHANGES', 'Há mudanças da IA sem decisão. Confirme ou reverta cada uma.', [{ itemIds: pendingIds(v) }]);
        const shown = [...new Set(v.rules.warnings.map((w) => w.rule))];
        const missing = shown.filter((c) => !b.confirmedWarnings.includes(c));
        if (missing.length) return err(422, 'WARNING_NOT_CONFIRMED', 'Confirme os avisos antes de aprovar.', [{ codes: missing }]);
        for (const other of versions) if (other.weekId === v.weekId && other.state === 'published') other.state = 'archived';
        const when = new Date().toISOString();
        Object.assign(v, {
          state: 'published', approvedByName: u.name, approvedAt: when, publishedAt: when, changeSummary: DIFF.summaryText, warningsAck: shown.filter((c) => b.confirmedWarnings.includes(c)),
          restrictionConfirmedAt: v.restrictionConfirmedAt ?? (b.restrictionConfirmed === true ? when : null), revision: v.revision + 1,
        });
        return { status: 200, body: { versionId: v.id, weekId: v.weekId, versionNo: v.no, state: 'published', publishedAt: when, approvedAt: when, approvedByName: u.name, changeSummary: v.changeSummary, warningsAck: v.warningsAck, pdfStatus: 'none' } };
      });
    }
    // Rotas 52 e 53 simplificadas para as semanas deste servidor falso. As semanas da revisão (faixa `e`) ficam em week-review-mock.mjs.
    if (req.method === 'POST' && action === '/validate') {
      const errors = errorsOf(v);
      return {
        status: 200,
        body: {
          errors, warnings: v.rules.warnings, rowsPerDay: [], ok: errors.length === 0, pendingChangeCount: v.rules.pending,
          restrictionConfirmRequired: !healthOk(weekOf(v).athleteId) && !v.restrictionConfirmedAt,
        },
      };
    }
    if (req.method === 'GET' && action === '/diff') {
      const prev = previousPublished(weekOf(v).athleteId, weekOf(v).startDate);
      return { status: 200, body: { previousVersionId: prev?.versionId ?? null, baseKind: prev ? 'previous_week' : 'none', previousStartDate: prev?.startDate ?? null, counts: DIFF.counts, items: [], summaryText: DIFF.summaryText } };
    }
    return null;
  }
  return { reset, control, handle };
}
