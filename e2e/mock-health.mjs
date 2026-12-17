// Parte do servidor falso para autorizações, ficha, marcas, lesões, catálogo e chaves gerais (HIST-ET-010 e HIST-ET-011).
// Responde no formato do contrato; src/test/mock-api.spec.ts confere. Só para teste.
import { randomUUID } from 'node:crypto';

const A = (n) => `0190a000-0000-7000-8000-0000000000${n}`;
const UUID_I = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const KINDS = ['health', 'health_diary', 'meal_ai', 'album', 'album_coach', 'bodyfat'];
const GOALS = ['strength', 'hypertrophy', 'conditioning', 'weight_loss', 'general'];
const LEVELS = ['beginner', 'intermediate', 'advanced'];
const REGIONS = ['neck', 'shoulder', 'elbow_wrist', 'upper_back', 'lower_back', 'hip', 'knee', 'ankle_foot', 'other'];
const EQUIPMENT = [
  ['barbell', 'Barra'], ['dumbbell', 'Halteres'], ['kettlebell', 'Kettlebell'], ['band', 'Faixa elástica'], ['pullup_bar', 'Barra fixa'], ['rings', 'Argolas'],
  ['box', 'Caixa de salto'], ['rope', 'Corda naval'], ['rower', 'Remo'], ['bike', 'Bicicleta'], ['skierg', 'Esqui ergômetro'], ['medicine_ball', 'Bola medicinal'],
  ['bench', 'Banco'], ['rack', 'Rack'], ['sled', 'Trenó'], ['jump_rope', 'Corda de pular'], ['ab_mat', 'Colchonete'],
];
const PATTERNS = [['squat', 'Agachar'], ['hinge', 'Dobrar o quadril'], ['push', 'Empurrar'], ['pull', 'Puxar'], ['carry', 'Carregar'], ['core', 'Core']];
const ex = (n, namePt, slug, patternCode, kind, extra = {}) => ({
  id: A(n), slug, namePt, patternCode, kind, isTechnique: false, highImpact: false, stressRegions: ['lower_back'], videoQuery: `${namePt} técnica`, equipment: ['barbell'], scope: 'base', archived: false, ...extra,
});
const EXERCISES = [
  ex('f1', 'Agachamento livre', 'agachamento-livre', 'squat', 'strength', { stressRegions: ['knee', 'hip'] }),
  ex('f2', 'Levantamento terra', 'levantamento-terra', 'hinge', 'strength'),
  ex('f3', 'Supino reto', 'supino-reto', 'push', 'strength', { stressRegions: ['shoulder'] }),
  ex('f4', 'Remada curvada', 'remada-curvada', 'pull', 'strength'),
  ex('f5', 'Corrida leve', 'corrida-leve', 'core', 'cardio', { equipment: [] }),
  ex('f6', 'Supino antigo', 'supino-antigo', 'push', 'strength', { archived: true }),
];
const strip = (t) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const isDate = (v) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v));
const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
const emptyConsents = () => Object.fromEntries(KINDS.map((k) => [k, { state: 'never', stale: false }]));
const cents = (v) => Math.round(v * 100);

/**
 * `deps`: `send`, `apiError`, `body`, `page` do servidor principal e `athletes()`, `links()` (os mapas são trocados no reset).
 */
export function createHealthMock(deps) {
  let consents; let flags; let profiles; let marks; let injuries;
  const reset = () => {
    flags = { realPhotoAi: false, bodyFatEstimate: false };
    profiles = new Map(); marks = new Map(); injuries = new Map();
    consents = new Map([
      [A('d1'), { ...emptyConsents(), health: { state: 'granted', stale: true } }], // texto desatualizado
      [A('d2'), { ...emptyConsents(), health: { state: 'granted', stale: false }, health_diary: { state: 'granted', stale: false }, album: { state: 'granted', stale: false }, album_coach: { state: 'declined', stale: false } }],
      [A('d3'), { ...emptyConsents(), health: { state: 'revoked', stale: false } }],
    ]);
  };
  reset();
  const consentsOf = (id) => { if (!consents.has(id)) consents.set(id, emptyConsents()); return consents.get(id); };
  const consentList = (id) => KINDS.map((kind) => ({ kind, state: consentsOf(id)[kind].state, stale: consentsOf(id)[kind].stale }));
  const healthOk = (id) => { const c = consentsOf(id).health; return c.state === 'granted' && !c.stale; };
  const profileOf = (id) => {
    const p = profiles.get(id) ?? { goal: null, level: null, daysPerWeek: null, minutesPerSession: null, showOnBoard: false, equipment: [] };
    const missing = ['goal', 'level', 'daysPerWeek', 'minutesPerSession'].filter((k) => p[k] === null);
    return { athleteId: id, ...p, equipment: [...p.equipment], complete: missing.length === 0, missing, bodyweightOnly: p.equipment.length === 0 };
  };
  const detailed = (code, message, item) => { const e = deps.apiError(code, message); e.error.details = [item]; return e; };
  const err = (res, status, code, message) => deps.send(res, status, deps.apiError(code, message));
  const invalid = (res) => err(res, 400, 'VALIDATION_FAILED', 'Dados inválidos.');
  const forbidden = (res) => err(res, 403, 'FORBIDDEN', 'Você não tem permissão para fazer isto.');
  const notFound = (res) => err(res, 404, 'NOT_FOUND', 'Não encontramos o que você procura.');
  const unprocessable = (res) => err(res, 422, 'VALIDATION_FAILED', 'Alguns dados estão inválidos. Confira os campos.');

  async function control(req, res, path, url) {
    if (!['/__test/consent', '/__test/flags', '/__test/profile', '/__test/injury', '/__test/injuries'].includes(path)) return false; // não lê o corpo de controles de outros blocos
    const b = req.method === 'POST' ? ((await deps.body(req)) ?? {}) : {};
    if (req.method === 'POST' && path === '/__test/consent') { // muda uma autorização do aluno (o aluno decide pelo aplicativo)
      consentsOf(b.athleteId)[b.kind] = { state: b.state, stale: b.stale === true };
      { deps.send(res, 200, { ok: true }); return true; }
    }
    if (req.method === 'POST' && path === '/__test/flags') { Object.assign(flags, b); { deps.send(res, 200, { ok: true }); return true; } }
    if (req.method === 'POST' && path === '/__test/profile') { // outro treinador altera a ficha
      const cur = profileOf(b.athleteId);
      profiles.set(b.athleteId, { goal: cur.goal, level: cur.level, daysPerWeek: cur.daysPerWeek, minutesPerSession: cur.minutesPerSession, showOnBoard: cur.showOnBoard, equipment: cur.equipment, ...b.patch });
      { deps.send(res, 200, { ok: true }); return true; }
    }
    if (req.method === 'POST' && path === '/__test/injury') { // outro treinador registra uma lesão
      const list = injuries.get(b.athleteId) ?? [];
      list.push({ id: randomUUID(), region: b.region ?? 'knee', patternCode: b.patternCode ?? null, note: b.note ?? null, status: 'active', startedOn: today(), closedOn: null, recordedBy: A('c2') });
      injuries.set(b.athleteId, list);
      { deps.send(res, 200, { ok: true }); return true; }
    }
    if (req.method === 'GET' && path === '/__test/injuries') { deps.send(res, 200, injuries.get(url.searchParams.get('athleteId')) ?? []); return true; }
    return false;
  }

  function profileRoute(req, res, a, linked, u) {
    return (async () => {
      if (req.method === 'GET') return (u.roles.admin || linked) ? deps.send(res, 200, profileOf(a.id)) : forbidden(res);
      if (req.method !== 'PUT') return err(res, 404, 'NOT_FOUND', 'Rota inexistente.');
      if (!linked) return forbidden(res);
      const b = await deps.body(req);
      const intOk = (v, lo, hi) => v === null || (Number.isInteger(v) && v >= lo && v <= hi);
      const ok = b && typeof b === 'object' && !Array.isArray(b) && (b.goal === null || GOALS.includes(b.goal)) && (b.level === null || LEVELS.includes(b.level))
        && intOk(b.daysPerWeek, 1, 7) && intOk(b.minutesPerSession, 20, 180) && Array.isArray(b.equipment) && b.equipment.length <= 17
        && b.equipment.every((c) => typeof c === 'string' && /^[a-z_]{2,30}$/.test(c)) && new Set(b.equipment).size === b.equipment.length && 'goal' in b && 'level' in b && 'daysPerWeek' in b && 'minutesPerSession' in b;
      if (!ok) return invalid(res);
      if (!b.equipment.every((c) => EQUIPMENT.some(([k]) => k === c))) return unprocessable(res);
      const old = profileOf(a.id);
      profiles.set(a.id, { goal: b.goal, level: b.level, daysPerWeek: b.daysPerWeek, minutesPerSession: b.minutesPerSession, showOnBoard: old.showOnBoard, equipment: b.equipment });
      return deps.send(res, 200, profileOf(a.id));
    })();
  }

  async function marksRoute(req, res, a, linked, exerciseId) {
    if (!linked) return forbidden(res);
    const list = marks.get(a.id) ?? [];
    const current = () => {
      const latest = new Map();
      for (const x of list) { const p = latest.get(x.exerciseId); if (!p || x.measuredOn >= p.measuredOn) latest.set(x.exerciseId, x); }
      return [...latest.values()].map((x) => ({ exerciseId: x.exerciseId, exerciseNamePt: EXERCISES.find((e) => e.id === x.exerciseId)?.namePt ?? '', oneRmKg: x.oneRmKg, measuredOn: x.measuredOn, source: x.source }))
        .sort((p, q) => p.exerciseNamePt.localeCompare(q.exerciseNamePt));
    };
    if (req.method === 'GET' && !exerciseId) return deps.send(res, 200, { marks: current() });
    if (req.method !== 'PUT' || !exerciseId) return err(res, 404, 'NOT_FOUND', 'Rota inexistente.');
    if (!UUID_I.test(exerciseId)) return invalid(res);
    const b = await deps.body(req);
    const v = b?.oneRmKg;
    const formatOk = b && typeof b === 'object' && typeof v === 'number' && v > 0 && v <= 999 && Math.abs(cents(v) - v * 100) < 1e-6 && isDate(b.measuredOn)
      && ['tested', 'estimated'].includes(b.source) && (b.confirmUnusual === undefined || typeof b.confirmUnusual === 'boolean');
    if (!formatOk) return invalid(res);
    const exercise = EXERCISES.find((e) => e.id === exerciseId);
    const reason = !exercise ? 'not_found' : exercise.archived ? 'archived' : exercise.kind !== 'strength' ? 'not_strength' : null;
    if (reason) return deps.send(res, 422, detailed('MARK_EXERCISE_INVALID', 'Este exercício não aceita marca.', { reason }));
    if (b.measuredOn > today()) return unprocessable(res);
    const prev = list.filter((x) => x.exerciseId === exerciseId && x.measuredOn !== b.measuredOn).sort((p, q) => (p.measuredOn < q.measuredOn ? 1 : -1))[0];
    const unusual = v > 300 || (prev && cents(v) * 10 > cents(prev.oneRmKg) * 13);
    if (unusual && b.confirmUnusual !== true) return deps.send(res, 409, detailed('MARK_CONFIRM_REQUIRED', 'Este valor está fora do comum. Confirme para gravar.', { oneRmKg: v, previousKg: prev?.oneRmKg ?? null }));
    const row = { exerciseId, oneRmKg: v, measuredOn: b.measuredOn, source: b.source };
    const at = list.findIndex((x) => x.exerciseId === exerciseId && x.measuredOn === b.measuredOn);
    if (at >= 0) list[at] = row; else list.push(row);
    marks.set(a.id, list);
    return deps.send(res, 200, current().find((x) => x.exerciseId === exerciseId && x.measuredOn === b.measuredOn) ?? current().find((x) => x.exerciseId === exerciseId));
  }

  async function injuriesRoute(req, res, a, linked, injuryId, u) {
    if (!linked) return forbidden(res); // administrador nunca lê nem escreve lesão
    if (!healthOk(a.id)) return deps.send(res, 403, detailed('CONSENT_REQUIRED', 'É preciso a autorização do aluno.', { kinds: ['health'] }));
    const list = injuries.get(a.id) ?? [];
    const noteOk = (n) => n === undefined || n === null || (typeof n === 'string' && n.length <= 300);
    if (req.method === 'GET' && !injuryId) {
      const rank = (i) => (i.status === 'active' ? 0 : 1);
      return deps.send(res, 200, { injuries: [...list].sort((p, q) => rank(p) - rank(q) || (p.startedOn < q.startedOn ? 1 : -1)), hiddenByConsent: false });
    }
    if (req.method === 'POST' && !injuryId) {
      const b = await deps.body(req);
      const ok = b && typeof b === 'object' && REGIONS.includes(b.region) && isDate(b.startedOn) && noteOk(b.note) && (b.patternCode === undefined || b.patternCode === null || (typeof b.patternCode === 'string' && /^[a-z_]{2,30}$/.test(b.patternCode)));
      if (!ok) return invalid(res);
      if (b.startedOn > today() || (b.patternCode && !PATTERNS.some(([k]) => k === b.patternCode))) return unprocessable(res);
      if (list.some((i) => i.status === 'active' && i.region === b.region && (i.patternCode ?? null) === (b.patternCode ?? null))) return err(res, 409, 'CONFLICT', 'Este valor já está em uso.');
      const row = { id: randomUUID(), region: b.region, patternCode: b.patternCode ?? null, note: b.note ?? null, status: 'active', startedOn: b.startedOn, closedOn: null, recordedBy: u.id };
      list.push(row); injuries.set(a.id, list);
      return deps.send(res, 201, row);
    }
    if (req.method === 'PATCH' && injuryId) {
      if (!UUID_I.test(injuryId)) return invalid(res);
      const b = await deps.body(req);
      const ok = b && typeof b === 'object' && !Array.isArray(b) && Object.keys(b).length > 0 && (b.status === undefined || b.status === 'closed') && noteOk(b.note) && (b.closedOn === undefined || isDate(b.closedOn));
      if (!ok) return invalid(res);
      const row = list.find((i) => i.id === injuryId);
      if (!row) return notFound(res);
      if (row.status === 'closed' || (b.closedOn !== undefined && b.status !== 'closed')) return unprocessable(res);
      const closedOn = b.status === 'closed' ? (b.closedOn ?? today()) : null;
      if (closedOn && (closedOn < row.startedOn || closedOn > today())) return unprocessable(res);
      if (b.note !== undefined) row.note = b.note;
      if (closedOn) { row.status = 'closed'; row.closedOn = closedOn; }
      return deps.send(res, 200, row);
    }
    return err(res, 404, 'NOT_FOUND', 'Rota inexistente.');
  }

  /** Devolve `true` quando tratou a rota. `u` é o usuário da sessão. */
  async function handle(req, res, path, url, u) {
    if (req.method === 'GET' && path === '/v1/features') return deps.send(res, 200, flags) ?? true;
    if (req.method === 'GET' && path === '/v1/catalog/meta') {
      return deps.send(res, 200, {
        methodVersion: '1', equipment: EQUIPMENT.map(([code, namePt]) => ({ code, namePt })), patterns: PATTERNS.map(([code, namePt]) => ({ code, namePt })),
        formats: [], conversions: { lbToKg: [], runEquivalents: [], rpePct: [], duToSu: 2 }, intents: [],
      }) ?? true;
    }
    if (req.method === 'GET' && path === '/v1/catalog/exercises') {
      const q = url.searchParams.get('q');
      const kind = url.searchParams.get('kind');
      const limit = url.searchParams.get('limit');
      const n = limit === null ? 50 : Number(limit);
      if ((kind !== null && !['strength', 'gymnastics', 'cardio', 'accessory'].includes(kind)) || (q !== null && (q.length < 1 || q.length > 80)) || !Number.isInteger(n) || n < 1 || n > 100) return invalid(res) ?? true;
      const rows = EXERCISES.filter((e) => !e.archived && (kind === null || e.kind === kind) && (q === null || strip(e.namePt).includes(strip(q))));
      return deps.send(res, 200, deps.page(rows, url, (e) => e)) ?? true;
    }
    const m = /^\/v1\/athletes\/([^/]+)\/(profile|marks|injuries)(?:\/([^/]+))?$/.exec(path);
    if (!m) return false;
    const a = UUID_I.test(m[1]) ? deps.athletes().find((x) => x.id === m[1]) : undefined;
    if (!a) return notFound(res) ?? true;
    const linked = u.roles.coach === true && deps.links().get(a.id)?.coachId === u.id;
    if (m[2] === 'profile' && !m[3]) await profileRoute(req, res, a, linked, u);
    else if (m[2] === 'marks') await marksRoute(req, res, a, linked, m[3]);
    else await injuriesRoute(req, res, a, linked, m[3], u);
    return true;
  }

  return { reset, control, handle, consentList };
}
