// Parte do servidor falso que responde a revisão da semana (rotas 50 a 54). Só para teste.
// Responde no formato do contrato (contract/openapi.json); src/test/mock-api.spec.ts confere isso.
// A validação é simplificada, mas devolve cada tipo de violação e de aviso (veja `/__test/week-inject-all`).
import { createHash, randomUUID } from 'node:crypto';

const UUID_I = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const E = (n) => `0190a000-0000-7000-8000-00000000f${String(n).padStart(3, '0')}`;
const W = (n) => `0190a000-0000-7000-8000-0000000e${ // faixa `e`: a faixa `b` é do servidor falso da nova semana
String(n).padStart(4, '0')}`;
const ATHLETE = '0190a000-0000-7000-8000-0000000000d2';
const COACH = '0190a000-0000-7000-8000-0000000000a1';
export const WEEK_IDS = { draft: W(1), published: W(2), generating: W(3), failed: W(4), missing: W(9) };
const KINDS = ['warmup', 'core', 'skill', 'strength', 'metcon', 'accessory', 'cooldown', 'recovery'];
const FORMATS = { amrap: { minutes: [1, 90] }, emom: { minutes: [1, 90] }, for_time: {}, ladder_21_15_9: {}, chipper: {}, n_rounds: { rounds: [2, 20] }, death_by: { step: [1, 10] }, intervals: { everyMin: [1, 15], times: [2, 20] }, tabata: {}, engine: { minutes: [1, 90] } };
const LOADS = ['none', 'pct_1rm', 'rpe'];
const CATEGORIES = ['up', 'down', 'swapped', 'added', 'removed', 'same', 'format_order'];
const RULES = [
  ['R01', 'PEAK_AFTER_PEAK', 'Pico depois de pico'], ['R02', 'ONLY_DELOAD_AFTER_PEAK', 'Depois do pico, só descarga'], ['R03', 'INJURY_CONFLICT', 'Exercício não permitido para este aluno'],
  ['R04', 'REHAB_NO_PERCENT_OR_MAX', 'Carga não permitida nesta semana'], ['R05', 'EQUIPMENT_MISSING', 'Equipamento que o aluno não tem'], ['R06', 'MOVEMENT_REPEAT', 'Movimento repetido em dias seguidos'],
  ['R07', 'PAGE_OVER_LIMIT', 'Página com linhas demais'], ['R08', 'NO_ONE_RM_FOR_PERCENT', 'Percentual sem marca de 1RM'], ['R09', 'VIDEO_QUERY_INVALID', 'Consulta de vídeo inválida'],
  ['R10', 'EXERCISE_NOT_ALLOWED', 'Exercício fora do catálogo da equipe'], ['R11', 'TRIO_NOT_DIVISIBLE', 'Repetições não divisíveis por três'], ['R12', 'CHANGE_PENDING', 'Mudança da IA sem decisão'],
  ['W01', 'LOAD_OUT_OF_RANGE', 'Carga fora da faixa'], ['W02', 'PAGE_FULL', 'Página cheia'], ['W03', 'DELOAD_VOLUME_OFF', 'Volume da descarga fora do esperado'],
  ['W04', 'PEAK_VOLUME_UP', 'Volume do pico acima da semana anterior'], ['W05', 'NO_ONE_RM_MARK', 'Sem marca de 1RM'],
].map(([rule, code, title]) => ({ rule, code, title }));
const CUT = 'Corte um acessório ou divida o dia em Parte 1 e Parte 2.';
const dateOf = (start, n) => new Date(Date.parse(`${start}T00:00:00Z`) + (n - 1) * 86_400_000).toISOString().slice(0, 10);

const item = (exerciseId, over = {}) => ({
  id: randomUUID(), exerciseId, sets: null, reps: null, perSide: false, durationSec: null, distanceM: null, calories: null,
  loadKind: 'none', loadValue: null, rpe: null, note: null, origin: 'ai', change: null, ...over,
});
const block = (kind, items, over = {}) => ({ id: randomUUID(), part: 1, kind, title: null, format: null, formatParams: {}, description: null, items, ...over });
const many = (n, ids) => Array.from({ length: n }, (_, i) => item(E(ids[i % ids.length]), { sets: 3, reps: 10 }));

/** `deps`: `send`, `apiError`, `body` do servidor principal e `exercise(id)` do catálogo falso (uma só lista de exercícios). */
export function createWeekReviewMock(deps) {
  let versions; let extra; let idem; let idemLog; let dropSave; let tick;
  const seed = () => ({
    [W(1)]: {
      id: W(1), weekId: W(11), versionNo: 1, state: 'draft', startDate: '2026-12-21', revision: 3, generation: null, updatedAt: '2026-12-17T12:00:00.000Z',
      days: [
        { dayIndex: 1, title: 'Força', parts: 1, blocks: [
          block('warmup', [item(E(8), { sets: 1, reps: 10 })]),
          block('strength', [
            item(E(1), { sets: 5, reps: 5, loadKind: 'pct_1rm', loadValue: 80, change: { field: 'pct_1rm', from: 78, to: 80, state: 'pending' } }),
            item(E(4), { sets: 3, reps: 5, loadKind: 'rpe', loadValue: 8, change: { field: 'rpe', from: 7, to: 8, state: 'pending' } }),
            item(E(2), { sets: 3, reps: 10, origin: 'coach' }),
          ], { title: 'Agachar e puxar', format: 'n_rounds', formatParams: { rounds: 3 } }),
        ] },
        { dayIndex: 2, title: 'Condicionamento', parts: 1, blocks: [block('metcon', many(14, [3, 7, 5]))] },
        { dayIndex: 3, title: 'Acessórios', parts: 1, blocks: [block('accessory', many(13, [7, 3]))] },
      ],
    },
    [W(2)]: {
      id: W(2), weekId: W(12), versionNo: 1, state: 'published', startDate: '2026-12-14', revision: 4, generation: null, updatedAt: '2026-12-10T12:00:00.000Z',
      days: [{ dayIndex: 1, title: 'Força', parts: 1, blocks: [block('strength', [
        item(E(1), { sets: 5, reps: 5, loadKind: 'pct_1rm', loadValue: 75 }), item(E(4), { sets: 3, reps: 5, loadKind: 'rpe', loadValue: 7 }), item(E(5), { sets: 3, reps: 10 }), item(E(7), { sets: 3, reps: 12 }),
      ])] }],
    },
    [W(3)]: { id: W(3), weekId: W(13), versionNo: 1, state: 'draft', startDate: '2026-12-28', revision: 1, generation: { status: 'running', failureCode: null, finishedAt: null }, updatedAt: '2026-12-17T12:00:00.000Z', days: [] },
    [W(4)]: { id: W(4), weekId: W(14), versionNo: 1, state: 'draft', startDate: '2026-12-28', revision: 1, generation: { status: 'failed', failureCode: 'AI_UNAVAILABLE', finishedAt: '2026-12-17T12:01:00.000Z' }, updatedAt: '2026-12-17T12:01:00.000Z', days: [] },
  });
  const reset = () => { versions = seed(); extra = []; idem = new Map(); idemLog = []; dropSave = null; tick = 0; };
  reset();

  const err = (status, code, message, details = []) => ({ status, body: { error: { code, message, details, requestId: 'req-mock', retryAfterSec: null } } });
  const invalid = () => err(400, 'VALIDATION_FAILED', 'Dados inválidos.');
  const notFound = () => err(404, 'NOT_FOUND', 'Não encontramos o que você procura.');
  const nameOf = (id) => deps.exercise(id)?.namePt ?? 'Exercício removido';
  const pending = (v) => v.days.flatMap((d) => d.blocks.flatMap((b) => b.items.filter((i) => i.change?.state === 'pending').map((i) => ({ day: d, item: i }))));

  const itemDto = (i, at) => {
    const ex = deps.exercise(i.exerciseId);
    return {
      id: i.id, position: at, exerciseId: i.exerciseId, exerciseName: ex?.namePt ?? 'Exercício removido', exerciseArchived: ex?.archived ?? false, videoQuery: ex?.videoQuery ?? null,
      sets: i.sets, reps: i.reps, perSide: i.perSide, durationSec: i.durationSec, restSec: i.restSec ?? null, distanceM: i.distanceM, calories: i.calories, loadKind: i.loadKind, loadValue: i.loadValue, rpe: i.rpe,
      note: i.note, origin: i.origin, change: i.change ? { ...i.change } : null, retestRecommended: i.exerciseId === E(4),
    };
  };
  const dto = (v) => ({
    view: 'coach', versionId: v.id, weekId: v.weekId, athleteId: ATHLETE, startDate: v.startDate, versionNo: v.versionNo, state: v.state, intent: 'progredir', phase: 'progressao',
    source: 'ai', startedFrom: 'ai', methodVersion: 'method-v1', revision: v.revision, updatedAt: v.updatedAt, createdBy: COACH, approvedBy: null, approvedByName: null, approvedAt: null,
    publishedAt: v.state === 'published' ? v.updatedAt : null, deliveredAt: null, changeSummary: null, warningsAck: [], restrictionConfirmedAt: null, aiRequestId: null,
    generation: v.generation, pdf: { status: 'none', artifactId: null, generatedAt: null }, pendingChangeCount: pending(v).length,
    days: v.days.map((d) => ({
      dayIndex: d.dayIndex, date: dateOf(v.startDate, d.dayIndex), title: d.title, parts: d.parts,
      blocks: d.blocks.map((b, bi) => ({ id: b.id, part: b.part, position: bi, kind: b.kind, title: b.title, format: b.format, formatParams: { ...b.formatParams }, description: b.description, items: b.items.map(itemDto) })),
    })),
  });

  /** Validação simplificada. Cada violação traz todos os campos do contrato. */
  function validation(v) {
    const errors = []; const warnings = []; const rowsPerDay = [];
    const make = (rule, d, it, detail = {}, suggestion = null) => {
      const r = RULES.find((x) => x.rule === rule);
      return { rule, code: r.code, severity: rule.startsWith('R') ? 'error' : 'warning', title: r.title, dayIndex: d ?? null, itemId: it?.id ?? null, exerciseName: it ? nameOf(it.exerciseId) : null, suggestion, detail };
    };
    for (const d of v.days) {
      for (const part of [1, 2]) {
        const rows = d.blocks.filter((b) => b.part === part && b.kind !== 'warmup').reduce((n, b) => n + b.items.length, 0);
        if (d.blocks.some((b) => b.part === part)) rowsPerDay.push({ dayIndex: d.dayIndex, part, rows, max: 13 });
        if (rows > 13) errors.push(make('R07', d.dayIndex, null, { part, lines: rows }, CUT));
        else if (rows === 13) warnings.push(make('W02', d.dayIndex, null, { part, lines: rows }, CUT));
      }
      for (const b of d.blocks) for (const it of b.items) {
        if (it.change?.state === 'pending') errors.push(make('R12', d.dayIndex, it, { field: it.change.field }));
        if (it.loadKind === 'pct_1rm' && it.loadValue === null) errors.push(make('R08', d.dayIndex, it, { exerciseCode: 'back_squat' }));
        if (deps.exercise(it.exerciseId)?.archived) errors.push(make('R10', d.dayIndex, it, { exerciseCode: 'arquivado' }));
      }
    }
    for (const e of extra) (e.rule.startsWith('R') ? errors : warnings).push(e);
    return { errors, warnings, rowsPerDay, ok: errors.length === 0, pendingChangeCount: pending(v).length, restrictionConfirmRequired: false };
  }
  const injectAll = () => {
    const first = versions[W(1)].days[0]?.blocks[1]?.items[2];
    return RULES.map((r) => {
      const week = r.rule === 'R01' || r.rule === 'R02';
      return { rule: r.rule, code: r.code, severity: r.rule.startsWith('R') ? 'error' : 'warning', title: r.title, dayIndex: week ? null : 1, itemId: week ? null : first.id, exerciseName: week ? null : nameOf(first.exerciseId),
        suggestion: r.rule === 'R05' ? 'Troque por Agachamento goblet.' : r.rule === 'R07' || r.rule === 'W02' ? CUT : null, detail: { reason: 'exemplo' } };
    }).filter((x) => x.rule !== 'R07' && x.rule !== 'W02' && x.rule !== 'R12' && x.rule !== 'R08' && x.rule !== 'R10');
  };

  const isNum = (x, min, max, int) => typeof x === 'number' && Number.isFinite(x) && x >= min && x <= max && (!int || Number.isInteger(x));
  const orNull = (x, min, max, int) => x === null || isNum(x, min, max, int);
  /** Confere o formato da árvore (400) como a API: campos a mais, kg, parte 3, tipo de bloco e dia repetido. */
  function checkDays(days) {
    if (!Array.isArray(days) || days.length > 7) return false;
    const only = (o, keys) => o && typeof o === 'object' && !Array.isArray(o) && Object.keys(o).every((k) => keys.includes(k));
    const seen = new Set(); let total = 0;
    for (const d of days) {
      if (!only(d, ['dayIndex', 'title', 'parts', 'blocks']) || !isNum(d.dayIndex, 1, 7, true) || seen.has(d.dayIndex) || !isNum(d.parts, 1, 2, true) || !Array.isArray(d.blocks) || d.blocks.length > 12) return false;
      if (d.title !== null && !(typeof d.title === 'string' && d.title.length <= 40)) return false;
      seen.add(d.dayIndex);
      for (const b of d.blocks) {
        if (!only(b, ['part', 'kind', 'title', 'format', 'formatParams', 'description', 'items']) || !isNum(b.part, 1, 2, true) || !KINDS.includes(b.kind) || !Array.isArray(b.items) || b.items.length > 40) return false;
        if (b.format !== null && !(b.format in FORMATS)) return false;
        if (!b.formatParams || typeof b.formatParams !== 'object' || Object.keys(b.formatParams).length > 8) return false;
        if (b.title !== null && !(typeof b.title === 'string' && b.title.length <= 60)) return false;
        if (b.description !== null && !(typeof b.description === 'string' && b.description.length <= 200)) return false;
        total += b.items.length;
        for (const i of b.items) {
          if (!only(i, ['id', 'exerciseId', 'sets', 'reps', 'perSide', 'durationSec', 'restSec', 'distanceM', 'calories', 'loadKind', 'loadValue', 'rpe', 'note', 'changeKeep'])) return false;
          if (!(typeof i.exerciseId === 'string' && UUID_I.test(i.exerciseId)) || (i.id !== undefined && !UUID_I.test(String(i.id))) || typeof i.perSide !== 'boolean' || !LOADS.includes(i.loadKind)) return false;
          if (!orNull(i.sets, 1, 20, true) || !orNull(i.reps, 1, 200, true) || !orNull(i.restSec ?? null, 1, 3600, true) || !orNull(i.durationSec, 1, 7200, true) || !orNull(i.distanceM, 1, 100000, true) || !orNull(i.calories, 1, 1000, true)) return false;
          if (!orNull(i.loadValue, 0, 999) || !orNull(i.rpe, 1, 10) || (i.rpe !== null && !Number.isInteger(i.rpe * 2))) return false;
          if (i.loadKind === 'none' && i.loadValue !== null) return false;
          if (i.loadKind === 'rpe' && i.loadValue !== null && (!isNum(i.loadValue, 1, 10) || !Number.isInteger(i.loadValue * 2))) return false;
          if (i.loadKind === 'pct_1rm' && i.loadValue !== null && !isNum(i.loadValue, 1, 130)) return false;
          if (i.note !== null && !(typeof i.note === 'string' && i.note.length <= 120)) return false;
          if (i.changeKeep !== undefined && typeof i.changeKeep !== 'boolean') return false;
        }
      }
    }
    return total <= 100;
  }
  /** Árvore enviada para o formato interno. Os ids mudam a cada gravação; a marca de mudança vem da versão gravada. */
  function build(v, days) {
    const old = new Map(v.days.flatMap((d) => d.blocks.flatMap((b) => b.items.map((i) => [i.id, i]))));
    for (const d of days) for (const b of d.blocks) for (const i of b.items) {
      const ex = deps.exercise(i.exerciseId);
      if (!ex || ex.archived) return { fail: err(422, 'VALIDATION_FAILED', 'Alguns dados estão inválidos. Confira os campos.', [{ exerciseId: i.exerciseId }]) };
      if (i.id !== undefined && !old.has(i.id)) return { fail: err(422, 'VALIDATION_FAILED', 'Alguns dados estão inválidos. Confira os campos.', [{ itemId: i.id }]) };
    }
    return {
      days: days.map((d) => ({
        dayIndex: d.dayIndex, title: d.title, parts: d.parts,
        blocks: d.blocks.map((b) => block(b.kind, b.items.map((i) => {
          const was = i.id !== undefined ? old.get(i.id) : undefined;
          let change = was && i.changeKeep ? was.change : null;
          if (change?.state === 'pending' && was && (i.loadValue !== was.loadValue || i.rpe !== was.rpe)) change = { ...change, state: 'confirmed' };
          return item(i.exerciseId, {
            sets: i.sets, reps: i.reps, perSide: i.perSide, durationSec: i.durationSec, restSec: i.restSec ?? null, distanceM: i.distanceM, calories: i.calories, loadKind: i.loadKind, loadValue: i.loadValue, rpe: i.rpe, note: i.note,
            origin: was?.origin ?? 'coach', change: change ? { ...change } : null,
          });
        }), { part: b.part, title: b.title, format: b.format, formatParams: { ...b.formatParams }, description: b.description })),
      })),
    };
  }

  /** Versão e vínculo: id malformado dá 400; versão desconhecida dá 404. Só treinador. */
  const open = (u, id) => (!(u.roles.coach || u.roles.admin) ? err(403, 'FORBIDDEN', 'Você não tem permissão para fazer isto.') : !UUID_I.test(id) ? invalid() : !versions[id] ? notFound() : null);
  const editable = (v) => (v.state !== 'draft' && v.state !== 'in_review' ? err(409, 'WEEK_NOT_EDITABLE', 'Esta semana não pode mais ser editada. Crie uma nova versão.', [{ state: v.state }])
    : v.generation && (v.generation.status === 'queued' || v.generation.status === 'running') ? err(409, 'WEEK_GENERATING', 'A IA ainda está montando esta semana.') : null);

  function diff(v) {
    const prevs = Object.values(versions).filter((x) => x.id !== v.id && x.state === 'published' && x.startDate < v.startDate).sort((a, b) => (a.startDate < b.startDate ? 1 : -1));
    const base = prevs[0] ?? null;
    const vals = (i) => ({ loadKind: i.loadKind, loadValue: i.loadValue, sets: i.sets, reps: i.reps, durationSec: i.durationSec, restSec: i.restSec ?? null, distanceM: i.distanceM, calories: i.calories });
    const flat = (x) => x.days.flatMap((d) => d.blocks.flatMap((b) => b.items.map((i, at) => ({ d: d.dayIndex, kind: b.kind, i, at }))));
    const before = base ? flat(base) : []; const used = new Set(); const items = [];
    for (const c of flat(v)) {
      const same = before.find((p) => !used.has(p.i.id) && p.d === c.d && p.i.exerciseId === c.i.exerciseId);
      const slot = same ? null : before.find((p) => !used.has(p.i.id) && p.d === c.d && p.kind === c.kind && p.at === c.at && !flat(v).some((o) => o.i.exerciseId === p.i.exerciseId && o.d === p.d));
      const p = same ?? slot;
      if (p) used.add(p.i.id);
      const score = (i) => (i.loadValue ?? 0) * 1000 + (i.sets ?? 0) * (i.reps ?? 0);
      const category = !p ? 'added' : slot ? 'swapped' : p.at !== c.at ? 'format_order' : score(c.i) > score(p.i) ? 'up' : score(c.i) < score(p.i) ? 'down' : 'same';
      items.push({ itemId: c.i.id, dayIndex: c.d, blockKind: c.kind, exerciseName: nameOf(c.i.exerciseId), previousExerciseName: slot ? nameOf(p.i.exerciseId) : null, category, before: p ? vals(p.i) : null, after: vals(c.i) });
    }
    for (const p of before) if (!used.has(p.i.id)) items.push({ itemId: null, dayIndex: p.d, blockKind: p.kind, exerciseName: nameOf(p.i.exerciseId), previousExerciseName: null, category: 'removed', before: vals(p.i), after: null });
    const counts = Object.fromEntries(CATEGORIES.map((c) => [c, items.filter((i) => i.category === c).length]));
    const label = { up: 'subiu', down: 'desceu', swapped: 'trocado', added: 'adicionado', removed: 'removido' };
    const order = ['up', 'down', 'swapped', 'added', 'removed'];
    const hl = items.filter((i) => i.category in label).sort((a, b) => order.indexOf(a.category) - order.indexOf(b.category) || a.dayIndex - b.dayIndex || a.exerciseName.localeCompare(b.exerciseName, 'pt-BR')).slice(0, 5).map((i) => `Dia ${i.dayIndex}: ${i.exerciseName} (${label[i.category]})`);
    const head = `Subiu: ${counts.up} · Desceu: ${counts.down} · Trocado: ${counts.swapped} · Adicionado: ${counts.added} · Removido: ${counts.removed}`;
    return { previousVersionId: base?.id ?? null, baseKind: base ? 'previous_week' : 'none', previousStartDate: base?.startDate ?? null, counts, items, summaryText: hl.length ? `${head}\n${hl.join('\n')}` : head };
  }

  const stamp = (v) => { v.revision += 1; v.updatedAt = new Date(Date.UTC(2026, 11, 17, 13, 0, (tick += 1))).toISOString(); };
  const replay = (req, kind, hash) => {
    const key = req.headers['idempotency-key'];
    if (typeof key !== 'string') return { key: null, hit: null };
    idemLog.push({ kind, key });
    const hit = idem.get(key);
    return { key, hit: hit && hit.hash === hash ? hit.res : null };
  };

  async function control(req, res, path) {
    if (req.method !== 'POST' || !path.startsWith('/__test/week-')) return false;
    const b = (await deps.body(req)) ?? {};
    const send = (body = { ok: true }) => { deps.send(res, 200, body); return true; };
    if (path === '/__test/week-inject-all') { extra = b.on === false ? [] : injectAll(); return send(); }
    if (path === '/__test/week-finish-generation') { // a IA termina: a semana ganha o conteúdo de exemplo
      const v = versions[W(3)]; v.generation = { status: 'succeeded', failureCode: null, finishedAt: '2026-12-17T12:05:00.000Z' }; v.days = seed()[W(2)].days; stamp(v); return send();
    }
    if (path === '/__test/week-external-save') { // outra tela grava antes: muda as séries do primeiro item e sobe a revisão
      const v = versions[b.versionId ?? W(1)]; const it = v.days[0]?.blocks.at(-1)?.items[0];
      if (it) it.sets = b.sets ?? 6;
      if (b.state) v.state = b.state;
      stamp(v); return send({ revision: v.revision });
    }
    if (path === '/__test/week-drop-next-save') { dropSave = { stored: b.stored === true }; return send(); }
    if (path === '/__test/week-idempotency') return send(idemLog);
    return false;
  }

  /** Rotas 50 a 54. Devolve true se tratou. */
  async function handle(req, res, path, url, u) {
    const m = /^\/v1\/week-versions\/([^/]+)(?:\/(content|validate|diff|change-decisions))?$/.exec(path);
    if (!m) return false;
    const [, id, sub] = m;
    const out = (r) => { deps.send(res, r.status, r.body); return true; };
    const ok = (body, status = 200) => { deps.send(res, status, body); return true; };
    const verb = req.method;
    if ((sub === undefined && verb !== 'GET') || (sub === 'content' && verb !== 'PUT') || (sub === 'validate' && verb !== 'POST') || (sub === 'diff' && verb !== 'GET') || (sub === 'change-decisions' && verb !== 'PUT')) return false;
    if (UUID_I.test(id) && !versions[id] && !id.includes('-0000000e')) return false; // semana do outro servidor falso (weeks-mock)
    const bad = open(u, id);
    if (bad) return out(bad);
    const v = versions[id];
    if (sub === undefined) return ok(dto(v));
    if (sub === 'diff') return ok(diff(v));
    const b = await deps.body(req);
    if (sub === 'validate') {
      if (b === null || typeof b !== 'object' || Array.isArray(b) || Object.keys(b).some((k) => k !== 'days')) return out(invalid());
      if (b.days === undefined) return ok(validation(v));
      if (!checkDays(b.days)) return out(invalid());
      const built = build(v, b.days);
      return built.fail ? out(built.fail) : ok(validation({ ...v, days: built.days }));
    }
    const hash = createHash('sha256').update(JSON.stringify(b)).digest('hex');
    const { key, hit } = replay(req, sub, hash);
    if (hit) return out(hit);
    const done = (r) => { if (key) idem.set(key, { hash, res: r }); return out(r); };
    const ifMatch = req.headers['if-match'];
    if (sub === 'content') {
      if (b === null || typeof b !== 'object' || Array.isArray(b) || Object.keys(b).some((k) => k !== 'days') || !checkDays(b.days) || (ifMatch !== undefined && !/^[1-9][0-9]*$/.test(ifMatch))) return out(invalid());
      const lock = editable(v);
      if (lock) return out(lock);
      if (ifMatch === undefined) return out(err(428, 'PRECONDITION_REQUIRED', 'Recarregue a semana antes de salvar.'));
      if (Number(ifMatch) !== v.revision) return out(err(409, 'REVISION_CONFLICT', 'A semana foi alterada em outra tela. Recarregue para ver a versão atual.', [{ currentRevision: v.revision, currentState: v.state, updatedAt: v.updatedAt }]));
      const built = build(v, b.days);
      if (built.fail) return out(built.fail);
      if (dropSave) { // a resposta se perde; com `stored`, a gravação já foi feita e a resposta fica guardada pela chave
        const d = dropSave; dropSave = null;
        if (d.stored) { v.days = built.days; stamp(v); if (key) idem.set(key, { hash, res: { status: 200, body: { revision: v.revision, validation: validation(v), version: dto(v) } } }); }
        return req.socket.destroy() ?? true;
      }
      v.days = built.days;
      if (v.state === 'in_review') v.state = 'draft';
      stamp(v);
      return done({ status: 200, body: { revision: v.revision, validation: validation(v), version: dto(v) } });
    }
    // change-decisions
    const list = b?.decisions;
    const shape = b && Object.keys(b).every((k) => k === 'decisions') && Array.isArray(list) && list.length >= 1 && list.length <= 100
      && list.every((x) => x && Object.keys(x).every((k) => k === 'itemId' || k === 'decision') && typeof x.itemId === 'string' && UUID_I.test(x.itemId) && ['confirm', 'revert'].includes(x.decision));
    if (!shape || (ifMatch !== undefined && !/^[1-9][0-9]*$/.test(ifMatch))) return out(invalid());
    const lock = editable(v);
    if (lock) return out(lock);
    if (ifMatch !== undefined && Number(ifMatch) !== v.revision) return out(err(409, 'REVISION_CONFLICT', 'A semana foi alterada em outra tela. Recarregue para ver a versão atual.', [{ currentRevision: v.revision, currentState: v.state, updatedAt: v.updatedAt }]));
    const all = v.days.flatMap((d) => d.blocks.flatMap((bl) => bl.items));
    if (list.some((x) => !all.some((i) => i.id === x.itemId))) return out(notFound());
    const seen = new Set(); const notPending = [];
    for (const x of list) { const it = all.find((i) => i.id === x.itemId); if (seen.has(x.itemId) || it.change?.state !== 'pending') notPending.push(x.itemId); seen.add(x.itemId); }
    if (notPending.length > 0) return out(err(409, 'CHANGE_NOT_PENDING', 'Esta mudança já foi decidida.', [{ itemIds: notPending }]));
    for (const x of list) {
      const it = all.find((i) => i.id === x.itemId);
      if (x.decision === 'confirm') it.change = { ...it.change, state: 'confirmed' };
      else { if (it.change.field === 'pct_1rm') { it.loadKind = 'pct_1rm'; it.loadValue = it.change.from; } else it.rpe = it.change.from; it.change = { ...it.change, state: 'reverted' }; }
    }
    stamp(v);
    const still = pending(v).map(({ day, item: it }) => ({ itemId: it.id, dayIndex: day.dayIndex, exerciseName: nameOf(it.exerciseId), field: it.change.field, from: it.change.from, to: it.change.to }));
    return done({ status: 200, body: { revision: v.revision, pending: still, validation: validation(v), version: dto(v) } });
  }
  return { reset, control, handle, ids: WEEK_IDS };
}
