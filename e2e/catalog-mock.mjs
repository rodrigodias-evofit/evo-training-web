// Parte do servidor falso que responde o catálogo de exercícios (rotas 40 a 46). Só para teste.
// Responde no formato do contrato (contract/openapi.json); src/test/mock-api.spec.ts confere isso.
const UUID_I = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const KINDS = ['strength', 'gymnastics', 'cardio', 'accessory'];
const REGIONS = ['neck', 'shoulder', 'elbow_wrist', 'upper_back', 'lower_back', 'hip', 'knee', 'ankle_foot'];
export const EQUIPMENT = [
  ['barbell', 'Barra'], ['plates', 'Anilhas'], ['rack', 'Rack'], ['bench', 'Banco'], ['pullup_bar', 'Barra fixa'], ['dumbbell', 'Halteres'], ['kettlebell', 'Kettlebell'],
  ['bike', 'Bicicleta ergométrica'], ['rower', 'Remo ergômetro'], ['jump_rope', 'Corda de pular'], ['box', 'Caixa de salto'], ['wall_ball', 'Bola de wall ball'],
  ['sled', 'Trenó'], ['rings', 'Argolas'], ['medicine_ball', 'Medicine ball'], ['band', 'Elástico'], ['treadmill', 'Esteira'],
].map(([code, namePt]) => ({ code, namePt }));
export const PATTERNS = [
  ['squat', 'Agachar'], ['hinge', 'Dobrar o quadril'], ['lunge', 'Avanço'], ['push_h', 'Empurrar na horizontal'], ['push_v', 'Empurrar na vertical'], ['pull_h', 'Puxar na horizontal'],
  ['pull_v', 'Puxar na vertical'], ['carry', 'Carregar'], ['core', 'Core'], ['olympic', 'Levantamento olímpico'], ['jump', 'Salto'], ['run', 'Corrida'], ['row', 'Remo'],
  ['bike', 'Bicicleta'], ['rope', 'Corda'], ['other', 'Outros'],
].map(([code, namePt]) => ({ code, namePt }));
const FORMATS = [
  ['amrap', 'AMRAP', [['minutes', 1, 90]]], ['emom', 'EMOM', [['minutes', 1, 90]]], ['for_time', 'For Time', []], ['ladder_21_15_9', '21-15-9', []], ['chipper', 'Chipper', []],
  ['n_rounds', 'N rounds', [['rounds', 2, 20]]], ['death_by', 'EMOM ascendente', [['step', 1, 10]]], ['intervals', 'Intervalos', [['everyMin', 1, 15], ['times', 2, 20]]],
  ['tabata', 'Tabata', []], ['engine', 'Recuperação (Z2)', [['minutes', 1, 90]]],
].map(([code, labelPt, params]) => ({ code, labelPt, params: params.map(([name, min, max]) => ({ name, min, max })) }));
const INTENTS = [
  ['progredir', 'Progredir'], ['segurar', 'Segurar'], ['renovar', 'Renovar'], ['progredir_carga_volume', 'Progredir carga e volume'], ['pico', 'Pico'], ['deload', 'Deload (descarga)'],
  ['readaptacao', 'Readaptação'],
].map(([code, labelPt]) => ({ code, labelPt }));
const META = {
  methodVersion: 'method-v1', equipment: EQUIPMENT, patterns: PATTERNS, formats: FORMATS, intents: INTENTS,
  conversions: {
    lbToKg: [{ lb: 45, kg: 20 }, { lb: 100, kg: 45 }, { lb: 225, kg: 100 }],
    runEquivalents: [{ runM: 200, bikeCal: [8, 10], rowM: 250, doubleUnders: 50 }],
    rpePct: [{ pct: 70, rpe: [6, 7] }, { pct: 80, rpe: [7, 8] }],
    duToSu: 2,
  },
};

const E = (n) => `0190a000-0000-7000-8000-00000000f${String(n).padStart(3, '0')}`;
const nameKey = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
const slugify = (s) => nameKey(s).replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 60);
const VIDEO_RE = /^[a-z0-9 ]{3,80} execucao$/;
const normalizeVideo = (raw) => {
  const s = raw.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
  return s.endsWith(' execucao') ? s : `${s} execucao`;
};
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const unb64 = (c) => { try { return JSON.parse(Buffer.from(c, 'base64url').toString('utf8')); } catch { return null; } };

const base = (n, slug, namePt, patternCode, kind, equipment, stressRegions, extra = {}) => ({
  id: E(n), scope: 'base', slug, namePt, patternCode, kind, equipment, stressRegions, isTechnique: false, highImpact: false, archived: false, substitutes: [],
  videoQuery: `${slug.replaceAll('_', ' ')} execucao`, ...extra,
});
const seed = () => [
  base(1, 'back_squat', 'Agachamento costas', 'squat', 'strength', ['barbell', 'rack'], ['knee', 'hip', 'lower_back', 'upper_back', 'shoulder', 'ankle_foot'], { substitutes: [{ missing: 'barbell', substituteId: E(2) }] }),
  base(2, 'goblet_squat', 'Agachamento goblet', 'squat', 'strength', ['kettlebell'], ['knee', 'hip', 'lower_back', 'elbow_wrist', 'ankle_foot']),
  base(3, 'air_squat', 'Agachamento livre', 'squat', 'gymnastics', [], ['knee', 'hip', 'lower_back', 'ankle_foot']),
  base(4, 'deadlift', 'Levantamento terra', 'hinge', 'strength', ['barbell'], ['hip', 'lower_back', 'upper_back', 'elbow_wrist', 'knee']),
  base(5, 'kettlebell_swing', 'Swing com kettlebell', 'hinge', 'strength', ['kettlebell'], ['hip', 'lower_back', 'shoulder', 'elbow_wrist', 'knee']),
  base(6, 'box_jump', 'Salto na caixa', 'jump', 'gymnastics', ['box'], ['knee', 'hip', 'ankle_foot', 'lower_back'], { highImpact: true }),
  base(7, 'push_up', 'Flexão de braço', 'push_h', 'gymnastics', [], ['shoulder', 'elbow_wrist']),
  base(8, 'mobility_flow', 'Mobilidade geral', 'other', 'accessory', [], ['shoulder', 'hip', 'lower_back', 'upper_back', 'knee', 'ankle_foot'], { isTechnique: true }),
  { ...base(20, 'remada_da_equipe', 'Remada da equipe', 'pull_h', 'strength', ['dumbbell'], ['upper_back', 'lower_back', 'shoulder', 'elbow_wrist']), scope: 'team', videoQuery: 'remada da equipe execucao' },
  { ...base(21, 'exercicio_antigo', 'Exercício antigo', 'other', 'accessory', [], ['hip']), scope: 'team', archived: true, videoQuery: 'exercicio antigo execucao' },
];

/** Estado e rotas do catálogo. `ctx` traz as ajudas do servidor principal. */
export function createCatalogMock() {
  let list = seed();
  let serial = 100;
  const reset = () => { list = seed(); serial = 100; };
  const visible = (u, e) => !e.archived || u.roles.admin || u.roles.coach;
  const dto = (e) => ({
    id: e.id, slug: e.slug, namePt: e.namePt, patternCode: e.patternCode, kind: e.kind, isTechnique: e.isTechnique, highImpact: e.highImpact,
    stressRegions: REGIONS.filter((r) => e.stressRegions.includes(r)), videoQuery: e.videoQuery, equipment: e.equipment, scope: e.scope, archived: e.archived,
  });
  const subsOf = (e) => e.substitutes.map((s) => { const t = list.find((x) => x.id === s.substituteId); return { missingEquipmentCode: s.missing, substitute: { id: t.id, slug: t.slug, namePt: t.namePt } }; });
  const detail = (e) => ({ ...dto(e), substitutes: subsOf(e) });
  const err = (status, code, message, details = []) => ({ status, body: { error: { code, message, details, requestId: 'req-mock', retryAfterSec: null } } });
  const invalid = () => err(400, 'VALIDATION_FAILED', 'Dados inválidos.');
  const unprocessable = () => err(422, 'VALIDATION_FAILED', 'Alguns dados estão inválidos. Confira os campos.');
  const notFound = () => err(404, 'NOT_FOUND', 'Não encontramos o que você procura.');
  const readonly = () => err(403, 'EXERCISE_READONLY', 'Exercício da plataforma não pode ser alterado. Crie uma cópia para a sua equipe.');
  const forbidden = () => err(403, 'FORBIDDEN', 'Você não tem permissão para fazer isto.');
  const strings = (a, max) => Array.isArray(a) && a.length <= max && a.every((x) => typeof x === 'string') && new Set(a).size === a.length;
  const known = (codes, all) => codes.every((c) => all.some((x) => x.code === c));
  const taken = (key, ignoreId) => list.some((e) => e.id !== ignoreId && !e.archived && nameKey(e.namePt) === key);

  /** Valida o corpo de criação (todos) ou de edição (`partial`). Devolve um erro pronto ou null. */
  function checkBody(b, partial) {
    if (!b || typeof b !== 'object' || Array.isArray(b)) return invalid();
    const has = (k) => k in b;
    if (partial && Object.keys(b).length === 0) return invalid();
    if ((!partial || has('namePt')) && !(typeof b.namePt === 'string' && b.namePt.length >= 1 && b.namePt.length <= 80)) return invalid();
    if ((!partial || has('patternCode')) && typeof b.patternCode !== 'string') return invalid();
    if ((!partial || has('kind')) && !KINDS.includes(b.kind)) return invalid();
    if ((!partial || has('stressRegions')) && !(strings(b.stressRegions, 9) && b.stressRegions.length >= 1 && b.stressRegions.every((r) => REGIONS.includes(r)))) return invalid();
    if ((!partial || has('equipment')) && !strings(b.equipment, 6)) return invalid();
    for (const k of ['highImpact', 'isTechnique']) if (has(k) && typeof b[k] !== 'boolean') return invalid();
    if (has('videoQuery') && typeof b.videoQuery !== 'string') return invalid();
    if (has('patternCode') && !known([b.patternCode], PATTERNS)) return unprocessable();
    if (has('equipment') && !known(b.equipment, EQUIPMENT)) return unprocessable();
    if (has('videoQuery') && !(VIDEO_RE.test(b.videoQuery) && !b.videoQuery.includes('&'))) return err(422, 'VIDEO_QUERY_INVALID', 'A consulta de vídeo deve ter só letras sem acento, números e espaços, e terminar em «execucao».');
    return null;
  }
  const nameTaken = () => err(409, 'EXERCISE_NAME_TAKEN', 'Já existe um exercício com este nome.');

  /** Rotas de controle do teste (sem sessão). Devolve true se tratou. */
  async function control(req, path, readBody) {
    if (req.method === 'POST' && path === '/__test/seed-exercises') { // acrescenta N exercícios da equipe
      const n = Number((await readBody())?.count ?? 0);
      for (let i = 0; i < n; i += 1) {
        const name = `Exercício Lote ${String(i + 1).padStart(3, '0')}`;
        serial += 1;
        list.push({ ...base(serial, slugify(name), name, 'other', 'accessory', [], ['hip']), scope: 'team', videoQuery: `${nameKey(name)} execucao`.replace(/[^a-z0-9 ]/g, '') });
      }
      return { status: 200, body: { ok: true } };
    }
    return null;
  }

  /** Rotas 40 a 46. Devolve `{ status, body }` ou null se a rota não é do catálogo. */
  async function handle(req, url, path, u, readBody) {
    if (req.method === 'GET' && path === '/v1/catalog/meta') return { status: 200, body: META };
    if (req.method === 'GET' && path === '/v1/catalog/exercises') {
      const g = (k) => url.searchParams.get(k);
      const limitRaw = g('limit');
      const limit = limitRaw === null ? 50 : Number(limitRaw);
      const cursor = g('cursor') === null ? null : (g('cursor').length <= 200 ? unb64(g('cursor')) : null);
      if ((g('q') !== null && g('q').length > 80) || (g('kind') !== null && !KINDS.includes(g('kind'))) || !Number.isInteger(limit) || limit < 1 || limit > 100
        || (g('cursor') !== null && !(cursor && typeof cursor.id === 'string')) || (g('includeArchived') !== null && !['true', 'false'].includes(g('includeArchived')))) return invalid();
      const codes = g('equipment') === null ? null : g('equipment').split(',');
      if ((g('pattern') !== null && !known([g('pattern')], PATTERNS)) || (codes && !known(codes, EQUIPMENT))) return unprocessable();
      const archivedToo = g('includeArchived') === 'true' && (u.roles.admin || u.roles.coach);
      const q = g('q') === null ? '' : nameKey(g('q'));
      const rows = list
        .filter((e) => (archivedToo || !e.archived) && (q === '' || nameKey(e.namePt).includes(q)) && (g('pattern') === null || e.patternCode === g('pattern'))
          && (g('kind') === null || e.kind === g('kind')) && (!codes || e.equipment.some((c) => codes.includes(c))))
        .sort((x, y) => (nameKey(x.namePt) < nameKey(y.namePt) ? -1 : nameKey(x.namePt) > nameKey(y.namePt) ? 1 : x.id < y.id ? -1 : 1));
      const at = cursor ? rows.findIndex((e) => e.id === cursor.id) + 1 : 0;
      const items = rows.slice(at, at + limit);
      return { status: 200, body: { items: items.map(dto), nextCursor: at + limit < rows.length ? b64({ id: items[items.length - 1].id }) : null } };
    }
    if (req.method === 'POST' && path === '/v1/catalog/exercises') {
      if (!(u.roles.admin || u.roles.coach)) return forbidden();
      const b = await readBody();
      const bad = checkBody(b, false);
      if (bad) return bad;
      if (taken(nameKey(b.namePt), null)) return nameTaken();
      let slug = slugify(b.namePt);
      for (let i = 2; list.some((e) => e.scope === 'team' && e.slug === slug); i += 1) slug = `${slugify(b.namePt)}_${i}`;
      serial += 1;
      const e = {
        id: E(serial), scope: 'team', slug, namePt: b.namePt, patternCode: b.patternCode, kind: b.kind, equipment: b.equipment, stressRegions: b.stressRegions,
        isTechnique: b.isTechnique ?? false, highImpact: b.highImpact ?? false, archived: false, substitutes: [], videoQuery: b.videoQuery ?? normalizeVideo(b.namePt),
      };
      if (!VIDEO_RE.test(e.videoQuery)) return err(422, 'VIDEO_QUERY_INVALID', 'A consulta de vídeo deve ter só letras sem acento, números e espaços, e terminar em «execucao».');
      list.push(e);
      return { status: 201, body: detail(e) };
    }
    const one = /^\/v1\/catalog\/exercises\/([^/]+)(\/substitutes)?$/.exec(path);
    if (!one) return null;
    if (!UUID_I.test(one[1])) return invalid();
    const e = list.find((x) => x.id === one[1]);
    const writer = req.method !== 'GET';
    if (writer && !(u.roles.admin || u.roles.coach)) return forbidden();
    if (!e || !visible(u, e)) return notFound();
    if (req.method === 'GET' && !one[2]) return { status: 200, body: detail(e) };
    if (writer && e.scope === 'base') return readonly();
    if (req.method === 'PATCH' && !one[2]) {
      const b = await readBody();
      const bad = checkBody(b, true);
      if (bad) return bad;
      if ('namePt' in b && taken(nameKey(b.namePt), e.id)) return nameTaken();
      for (const k of ['namePt', 'patternCode', 'kind', 'stressRegions', 'equipment', 'highImpact', 'isTechnique', 'videoQuery']) if (k in b) e[k] = b[k];
      if ('equipment' in b) e.substitutes = e.substitutes.filter((s) => b.equipment.includes(s.missing));
      return { status: 200, body: detail(e) };
    }
    if (req.method === 'DELETE' && !one[2]) { e.archived = true; return { status: 204 }; }
    if (req.method === 'PUT' && one[2]) {
      const b = await readBody();
      const ok = b && Array.isArray(b.substitutes) && b.substitutes.every((s) => s && typeof s.missingEquipmentCode === 'string' && typeof s.substituteId === 'string' && UUID_I.test(s.substituteId));
      if (!ok) return invalid();
      const seen = new Set();
      for (const [index, s] of b.substitutes.entries()) {
        const t = list.find((x) => x.id === s.substituteId && visible(u, x));
        const reason = seen.has(s.missingEquipmentCode) ? 'duplicate' : !e.equipment.includes(s.missingEquipmentCode) ? 'not_required' : s.substituteId === e.id ? 'self'
          : !t ? 'not_found' : t.archived ? 'archived' : t.equipment.includes(s.missingEquipmentCode) ? 'requires_missing' : null;
        seen.add(s.missingEquipmentCode);
        if (reason) return err(422, 'SUBSTITUTE_INVALID', 'Este substituto não serve para o equipamento ausente.', [{ index, reason }]);
      }
      e.substitutes = b.substitutes.map((s) => ({ missing: s.missingEquipmentCode, substituteId: s.substituteId }));
      return { status: 200, body: { substitutes: subsOf(e) } };
    }
    return null;
  }
  const find = (id) => list.find((e) => e.id === id); // usado pelas marcas de 1RM
  return { reset, control, handle, find, meta: META, exercises: () => list, ids: { backSquat: E(1), gobletSquat: E(2), airSquat: E(3), deadlift: E(4), kettlebellSwing: E(5), teamRow: E(20), teamArchived: E(21) } };
}
