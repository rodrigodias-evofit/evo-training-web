// Parte do servidor falso que responde turmas, WOD e quadro (rotas 69 a 80) e o PDF do WOD (rotas 81 e 82). Só para teste.
// Responde no formato do contrato (contract/openapi.json); src/test/mock-api.spec.ts confere isso.
// Usa o catálogo falso (exercícios e formatos) e a lista de alunos do servidor principal; não tem catálogo próprio.
import { createHash, randomUUID } from 'node:crypto';

const UUID_I = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const A = (n) => `0190a000-0000-7000-8000-0000000000${n}`; // mesmos alunos do servidor principal
const COACH = A('a1'); // treinador do login aluno@exemplo.test
const cohortId = (n) => `0190a000-0000-7000-8000-c0c0${String(n).padStart(8, '0')}`;
const wodId = (n) => `0190a000-0000-7000-8000-b0d0${String(n).padStart(8, '0')}`;
const BIKE_EXERCISE = '0190a000-0000-7000-8000-00000000f030';
const nameKey = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const unb64 = (c) => { try { return JSON.parse(Buffer.from(c, 'base64url').toString('utf8')); } catch { return null; } };
const isInt = (v, min, max) => Number.isInteger(v) && v >= min && v <= max;
const nullOr = (v, ok) => v === null || ok(v);
const text = (v, max) => typeof v === 'string' && v.length <= max;
const err = (status, code, message, details = []) => ({ status, body: { error: { code, message, details, requestId: 'req-mock', retryAfterSec: null } } });
const invalid = () => err(400, 'VALIDATION_FAILED', 'Dados inválidos.');
const notFound = () => err(404, 'NOT_FOUND', 'Não encontramos o que você procura.');
const forbidden = () => err(403, 'FORBIDDEN', 'Você não tem permissão para fazer isto.');
const KINDS_ORDER = ['time', 'rounds_reps', 'load'];
/** Todo aluno tem todo equipamento, menos a bicicleta: só o Aluno Um Exemplo tem. Assim só movimento com bicicleta gera sugestão. */
const hasEquipment = (athleteId, code) => code !== 'bike' || athleteId === A('d1');
const FOOTER = {
  perAthlete: (n) => `${n} por atleta`, perAthleteNamed: (name, n) => `${name}: ${n} por atleta`,
  alternate: 'Dupla: revezam', free: 'Dupla: divisão livre',
};
const COPY_SUFFIX = ' (cópia)';
const WOD_PDF = Buffer.from('%PDF-1.4\n1 0 obj << /Type /Catalog >> endobj\ntrailer << /Root 1 0 R >>\n%%EOF\n');

/** Estado e rotas de turmas e WOD. `ctx.catalog` é o catálogo falso; `ctx.athletes` e `ctx.links` leem o estado do servidor principal. */
export function createWodsMock(ctx) {
  let cohorts;
  let wods;
  let results; // resultados dos alunos: { wodId, athleteId, scale, kind, timeMs, rounds, extraReps, loadKg, performedAt }
  let idem;
  let publishLog;
  let dropNext;
  let serial;
  let pdfs; // PDF do WOD: wodId -> { artifactId, status, reads }

  const block = (title, movements) => ({ id: randomUUID(), title, description: null, movements: movements.map((m) => ({ id: randomUUID(), reps: null, durationSec: null, distanceM: null, calories: null, rxText: null, scaledExerciseId: null, scaledText: null, ...m })) });
  const reset = () => {
    const { backSquat, deadlift, airSquat } = ctx.catalog.ids;
    serial = 100;
    idem = new Map(); publishLog = []; dropNext = false; pdfs = new Map();
    cohorts = [
      { id: cohortId(1), name: 'Turma da manhã', members: [A('d2'), A('d3'), A('d1')], createdAt: '2026-12-10T12:00:00.000Z', archivedAt: null },
      { id: cohortId(2), name: 'Turma da noite', members: [A('d2')], createdAt: '2026-12-12T12:00:00.000Z', archivedAt: null },
      { id: cohortId(3), name: 'Turma antiga', members: [], createdAt: '2026-11-01T12:00:00.000Z', archivedAt: '2026-12-01T12:00:00.000Z' },
    ];
    wods = [
      {
        id: wodId(1), title: 'Treino de sexta', format: 'for_time', formatParams: { minutes: null, rounds: null, step: null, everyMin: null, times: null }, timeCapSec: 1200,
        modality: 'solo', pairSplit: null, state: 'published', cohortId: cohortId(1), notes: null, publishedAt: '2026-12-15T12:00:00.000Z', authorId: COACH,
        createdAt: '2026-12-14T12:00:00.000Z', updatedAt: '2026-12-15T12:00:00.000Z',
        blocks: [block('Bloco único', [{ exerciseId: deadlift, reps: 21, rxText: '60 kg', scaledText: '40 kg' }, { exerciseId: airSquat, reps: 15 }])],
      },
      {
        id: wodId(2), title: 'Treino de segunda', format: 'amrap', formatParams: { minutes: 12, rounds: null, step: null, everyMin: null, times: null }, timeCapSec: null,
        modality: 'solo', pairSplit: null, state: 'draft', cohortId: null, notes: null, publishedAt: null, authorId: COACH,
        createdAt: '2026-12-16T12:00:00.000Z', updatedAt: '2026-12-16T12:00:00.000Z',
        blocks: [block(null, [{ exerciseId: backSquat, reps: 10, rxText: '40 kg' }])],
      },
    ];
    const at = (m) => `2026-12-15T13:${String(m).padStart(2, '0')}:00.000Z`;
    results = [
      { wodId: wodId(1), athleteId: A('d2'), scale: 'rx', kind: 'time', timeMs: 90000, performedAt: at(1) },
      { wodId: wodId(1), athleteId: A('d3'), scale: 'rx', kind: 'time', timeMs: 60000, performedAt: at(2) },
      { wodId: wodId(1), athleteId: A('d1'), scale: 'rx', kind: 'time', timeMs: 75000, performedAt: at(3) },
      { wodId: wodId(1), athleteId: A('d4'), scale: 'scaled', kind: 'time', timeMs: 120000, performedAt: at(4) },
    ];
  };

  const visible = (id) => ctx.catalog.exercises().some((e) => e.id === id && !e.archived);
  const exName = (id) => ctx.catalog.exercises().find((e) => e.id === id)?.namePt ?? '';
  const exVideo = (id) => ctx.catalog.exercises().find((e) => e.id === id)?.videoQuery ?? '';
  const athleteName = (id) => ctx.athletes().find((a) => a.id === id)?.name ?? 'Aluno';
  const mine = (u, athleteId) => u.roles.admin || ctx.links().get(athleteId)?.coachId === u.id;
  const cohortOf = (id) => cohorts.find((c) => c.id === id);
  const active = (c) => c && !c.archivedAt;
  const newest = (a, b) => (a.createdAt === b.createdAt ? (a.id < b.id ? 1 : -1) : a.createdAt < b.createdAt ? 1 : -1);

  const cohortDto = (c, u) => {
    const members = c.members.filter((id) => mine(u, id));
    return { id: c.id, name: c.name, memberCount: c.members.length, members: members.map((id) => ({ athleteId: id, name: athleteName(id) })), archivedAt: c.archivedAt, createdAt: c.createdAt };
  };

  function footer(w) {
    if (w.modality === 'pair') return w.pairSplit === 'alternate' ? FOOTER.alternate : FOOTER.free;
    if (w.modality !== 'trio') return null;
    const per = w.blocks.flatMap((b) => b.movements).filter((m) => m.reps !== null && m.reps > 0 && m.reps % 3 === 0).map((m) => ({ id: m.exerciseId, n: m.reps / 3 }));
    if (per.length === 0) return null;
    if (new Set(per.map((p) => p.n)).size === 1) return FOOTER.perAthlete(per[0].n);
    return per.map((p) => FOOTER.perAthleteNamed(exName(p.id), p.n)).join(' · ');
  }
  const wodDto = (w) => ({
    id: w.id, title: w.title, format: w.format, formatParams: w.formatParams, timeCapSec: w.timeCapSec, modality: w.modality, pairSplit: w.pairSplit, state: w.state,
    cohortId: w.cohortId, cohortName: w.cohortId ? (cohortOf(w.cohortId)?.name ?? null) : null, notes: w.notes, publishedAt: w.publishedAt, authorId: w.authorId,
    createdAt: w.createdAt, updatedAt: w.updatedAt, footerSplit: footer(w),
    blocks: w.blocks.map((b, bi) => ({
      id: b.id, position: bi + 1, title: b.title, description: b.description,
      movements: b.movements.map((m, mi) => ({
        id: m.id, position: mi + 1, exerciseId: m.exerciseId, exerciseName: exName(m.exerciseId), videoQuery: exVideo(m.exerciseId), reps: m.reps, durationSec: m.durationSec,
        distanceM: m.distanceM, calories: m.calories, rxText: m.rxText, scaledExerciseId: m.scaledExerciseId, scaledExerciseName: m.scaledExerciseId ? exName(m.scaledExerciseId) : null, scaledText: m.scaledText,
      })),
    })),
  });
  const listItem = (w) => ({ id: w.id, title: w.title, format: w.format, modality: w.modality, state: w.state, cohortId: w.cohortId, cohortName: w.cohortId ? (cohortOf(w.cohortId)?.name ?? null) : null, publishedAt: w.publishedAt, updatedAt: w.updatedAt });

  /** Só devolve contagens: a sugestão nunca leva nome de aluno. A conversão vem da tabela do catálogo falso (bicicleta com calorias). */
  function conversions(w) {
    const targets = w.cohortId ? (cohortOf(w.cohortId)?.members ?? []) : ctx.athletes().filter((a) => a.status === 'active').map((a) => a.id);
    const out = [];
    w.blocks.forEach((b, bi) => b.movements.forEach((m, mi) => {
      const equipment = ctx.catalog.exercises().find((e) => e.id === m.exerciseId)?.equipment ?? [];
      for (const code of [...equipment].sort()) {
        const missing = targets.filter((id) => !hasEquipment(id, code)).length;
        if (missing === 0) continue;
        const row = code === 'bike' && m.calories !== null ? ctx.catalog.meta.conversions.runEquivalents.find((r) => r.bikeCal.includes(m.calories)) : undefined;
        out.push({ blockPosition: bi + 1, movementPosition: mi + 1, exerciseId: m.exerciseId, missingEquipment: code, athletesMissing: missing, conversion: row ? `Corrida de ${row.runM} m` : null });
      }
    }));
    return out;
  }

  /** Corpo do contrato (WodRequest). Devolve true se o formato está certo; as regras do método vêm depois. */
  function shapeOk(b) {
    if (!b || typeof b !== 'object' || Array.isArray(b)) return false;
    const p = b.formatParams;
    const paramsOk = p && typeof p === 'object' && ['minutes', 'rounds', 'step', 'everyMin', 'times'].every((k) => k in p && nullOr(p[k], (v) => isInt(v, 1, 999)));
    const movement = (m) => m && typeof m.exerciseId === 'string' && UUID_I.test(m.exerciseId) && nullOr(m.reps, (v) => isInt(v, 1, 999)) && nullOr(m.durationSec, (v) => isInt(v, 1, 7200))
      && nullOr(m.distanceM, (v) => isInt(v, 1, 100000)) && nullOr(m.calories, (v) => isInt(v, 1, 999)) && nullOr(m.rxText, (v) => text(v, 60))
      && nullOr(m.scaledExerciseId, (v) => typeof v === 'string' && UUID_I.test(v)) && nullOr(m.scaledText, (v) => text(v, 60))
      && [m.reps, m.durationSec, m.distanceM, m.calories].some((v) => v !== null);
    const blockOk = (bl) => bl && nullOr(bl.title, (v) => text(v, 60)) && nullOr(bl.description, (v) => text(v, 200)) && Array.isArray(bl.movements) && bl.movements.length >= 1 && bl.movements.length <= 12 && bl.movements.every(movement);
    return typeof b.title === 'string' && b.title.length >= 1 && b.title.length <= 80 && ctx.catalog.meta.formats.some((f) => f.code === b.format) && paramsOk
      && nullOr(b.timeCapSec, (v) => isInt(v, 60, 7200)) && ['solo', 'pair', 'trio'].includes(b.modality) && (b.pairSplit === null || ['alternate', 'free'].includes(b.pairSplit))
      && nullOr(b.cohortId, (v) => typeof v === 'string' && UUID_I.test(v)) && nullOr(b.notes, (v) => text(v, 300))
      && Array.isArray(b.blocks) && b.blocks.length >= 1 && b.blocks.length <= 5 && b.blocks.every(blockOk);
  }
  /** Regras do WOD: R07 (14 movimentos ou mais), R10 (exercício invisível), R11 (trio) e FORMAT (dupla e parâmetros do formato). */
  function violations(b) {
    const v = [];
    const moves = b.blocks.flatMap((bl, bi) => bl.movements.map((m, mi) => ({ m, path: `blocks.${bi}.movements.${mi}` })));
    if (moves.length >= 14) v.push({ rule: 'R07', path: 'blocks' });
    for (const { m, path } of moves) {
      if (!visible(m.exerciseId)) v.push({ rule: 'R10', path: `${path}.exerciseId` });
      if (m.scaledExerciseId !== null && !visible(m.scaledExerciseId)) v.push({ rule: 'R10', path: `${path}.scaledExerciseId` });
      if (b.modality === 'trio' && m.reps !== null && m.reps % 3 !== 0) v.push({ rule: 'R11', path: `${path}.reps` });
    }
    if ((b.modality === 'pair') !== (b.pairSplit !== null)) v.push({ rule: 'FORMAT', path: 'pairSplit' });
    const field = ctx.catalog.meta.formats.find((f) => f.code === b.format).params.find((p) => !isInt(b.formatParams[p.name], p.min, p.max));
    if (field) v.push({ rule: 'FORMAT', path: `formatParams.${field.name}` });
    return v;
  }
  const ruleError = (v) => err(422, 'WOD_RULE_VIOLATION', 'O WOD não segue as regras do formato. Confira os movimentos.', v);
  const notEditable = () => err(409, 'WOD_NOT_EDITABLE', 'Este WOD já foi publicado. Duplique para editar.');
  const fromBody = (b) => ({
    title: b.title, format: b.format, formatParams: b.formatParams, timeCapSec: b.timeCapSec, modality: b.modality, pairSplit: b.pairSplit, cohortId: b.cohortId, notes: b.notes,
    blocks: b.blocks.map((bl) => ({ id: randomUUID(), title: bl.title, description: bl.description, movements: bl.movements.map((m) => ({ id: randomUUID(), ...m })) })),
  });
  const cohortGone = (id) => id !== null && !active(cohortOf(id));

  const compare = {
    time: (a, b) => a.timeMs - b.timeMs || Date.parse(a.performedAt) - Date.parse(b.performedAt),
    rounds_reps: (a, b) => b.rounds - a.rounds || b.extraReps - a.extraReps || Date.parse(a.performedAt) - Date.parse(b.performedAt),
    load: (a, b) => b.loadKg - a.loadKg || Date.parse(a.performedAt) - Date.parse(b.performedAt),
  };
  function board(w, u) {
    const rows = results.filter((r) => r.wodId === w.id && (u.roles.coach || r.athleteId === u.id));
    const groups = [];
    for (const scale of ['rx', 'scaled']) {
      for (const kind of KINDS_ORDER) {
        const list = rows.filter((r) => r.scale === scale && r.kind === kind).sort(compare[kind]);
        if (list.length === 0) continue;
        groups.push({
          scale, resultKind: kind,
          entries: list.map((r, i) => ({
            position: i + 1, athleteId: r.athleteId, athleteName: athleteName(r.athleteId), isMe: r.athleteId === u.id, timeMs: r.timeMs ?? null, rounds: r.rounds ?? null,
            extraReps: r.extraReps ?? null, loadKg: r.loadKg ?? null, performedAt: r.performedAt,
          })),
        });
      }
    }
    return { wodId: w.id, groups };
  }

  /** Rotas de controle do teste (sem sessão). Devolve `{ status, body }` ou null. */
  async function control(req, path, readBody) {
    if (req.method === 'POST' && path === '/__test/seed-bike-wod') { // exercício com bicicleta e um rascunho que o usa (tem calorias)
      const ex = ctx.catalog.exercises();
      if (!ex.some((e) => e.id === BIKE_EXERCISE)) {
        ex.push({ id: BIKE_EXERCISE, scope: 'team', slug: 'bike_exemplo', namePt: 'Bike Exemplo', patternCode: 'bike', kind: 'cardio', equipment: ['bike'], stressRegions: ['knee'], isTechnique: false, highImpact: false, archived: false, substitutes: [], videoQuery: 'bike exemplo execucao' });
      }
      const w = { id: wodId(3), title: 'Treino com bike', format: 'amrap', formatParams: { minutes: 10, rounds: null, step: null, everyMin: null, times: null }, timeCapSec: null, modality: 'solo', pairSplit: null, state: 'draft', cohortId: cohortId(1), notes: null, publishedAt: null, authorId: COACH, createdAt: '2026-12-16T13:00:00.000Z', updatedAt: '2026-12-16T13:00:00.000Z', blocks: [block(null, [{ exerciseId: BIKE_EXERCISE, calories: 10 }])] };
      wods = [w, ...wods.filter((x) => x.id !== w.id)];
      return { status: 200, body: { wodId: w.id } };
    }
    if (req.method === 'POST' && path === '/__test/wods-drop-next') { dropNext = true; return { status: 200, body: { ok: true } }; }
    if (req.method === 'GET' && path === '/__test/wods-publish-log') return { status: 200, body: publishLog };
    if (req.method === 'POST' && path === '/__test/seed-wods') { // acrescenta N rascunhos
      const n = Number((await readBody())?.count ?? 0);
      for (let i = 0; i < n; i += 1) {
        serial += 1;
        wods.push({ id: wodId(serial), title: `Treino Lote ${String(i + 1).padStart(3, '0')}`, format: 'for_time', formatParams: { minutes: null, rounds: null, step: null, everyMin: null, times: null }, timeCapSec: null, modality: 'solo', pairSplit: null, state: 'draft', cohortId: null, notes: null, publishedAt: null, authorId: COACH, createdAt: new Date(Date.UTC(2026, 9, 1, 12, i)).toISOString(), updatedAt: new Date(Date.UTC(2026, 9, 1, 12, i)).toISOString(), blocks: [block(null, [{ exerciseId: ctx.catalog.ids.airSquat, reps: 10 }])] });
      }
      return { status: 200, body: { ok: true } };
    }
    return null;
  }

  function page(url, rows, map) {
    const g = (k) => url.searchParams.get(k);
    const limitRaw = g('limit');
    const limit = limitRaw === null ? 50 : Number(limitRaw);
    const cursor = g('cursor') === null ? null : (g('cursor').length <= 200 ? unb64(g('cursor')) : null);
    if (!Number.isInteger(limit) || limit < 1 || limit > 100 || (g('cursor') !== null && !(cursor && typeof cursor.id === 'string' && rows.some((r) => r.id === cursor.id)))) return null;
    const at = cursor ? rows.findIndex((r) => r.id === cursor.id) + 1 : 0;
    const items = rows.slice(at, at + limit);
    return { items: items.map(map), nextCursor: at + limit < rows.length ? b64({ id: items[items.length - 1].id }) : null };
  }

  /** Rotas 69 a 80. Devolve `{ status, body }` (ou `{ drop: true }` para perder a resposta) e null se a rota não é destas. */
  async function handle(req, url, path, u, readBody) {
    const coach = u.roles.coach;
    if (path === '/v1/cohorts') {
      if (req.method === 'GET') {
        if (!(u.roles.admin || coach)) return forbidden();
        const archived = url.searchParams.get('archived');
        if (archived !== null && !['true', 'false'].includes(archived)) return invalid();
        const rows = cohorts.filter((c) => (archived === 'true') === Boolean(c.archivedAt)).sort(newest);
        const out = page(url, rows, (c) => cohortDto(c, u));
        return out ? { status: 200, body: out } : invalid();
      }
      if (req.method === 'POST') {
        if (!coach) return forbidden();
        const b = await readBody();
        const ids = b?.athleteIds;
        if (!b || !text(b.name, 80) || b.name.trim() === '' || !Array.isArray(ids) || ids.length > 200 || new Set(ids).size !== ids.length || !ids.every((x) => typeof x === 'string' && UUID_I.test(x))) return invalid();
        if (!ids.every((id) => ctx.athletes().some((a) => a.id === id && a.status === 'active') && mine(u, id))) return notFound();
        if (cohorts.some((c) => active(c) && nameKey(c.name) === nameKey(b.name))) return err(409, 'CONFLICT', 'Não foi possível concluir: este valor já existe.');
        serial += 1;
        const c = { id: cohortId(serial), name: b.name.trim(), members: ids, createdAt: new Date().toISOString(), archivedAt: null };
        cohorts.push(c);
        return { status: 201, body: cohortDto(c, u) };
      }
      return null;
    }
    const one = /^\/v1\/cohorts\/([^/]+)(\/members)?$/.exec(path);
    if (one) {
      if (!['PATCH', 'PUT', 'DELETE'].includes(req.method) || (one[2] && req.method !== 'PUT') || (!one[2] && req.method === 'PUT')) return null;
      if (!coach) return forbidden();
      if (!UUID_I.test(one[1])) return invalid();
      const b = req.method === 'DELETE' ? {} : await readBody();
      const c = cohortOf(one[1]);
      if (req.method === 'PATCH') {
        if (!b || !text(b.name, 80) || b.name.trim() === '') return invalid();
        if (!active(c)) return notFound();
        if (cohorts.some((x) => x.id !== c.id && active(x) && nameKey(x.name) === nameKey(b.name))) return err(409, 'CONFLICT', 'Não foi possível concluir: este valor já existe.');
        c.name = b.name.trim();
        return { status: 200, body: cohortDto(c, u) };
      }
      if (req.method === 'PUT') {
        const ids = b?.athleteIds;
        if (!b || !Array.isArray(ids) || ids.length > 200 || new Set(ids).size !== ids.length || !ids.every((x) => typeof x === 'string' && UUID_I.test(x))) return invalid();
        if (!active(c)) return notFound();
        const seen = c.members.filter((id) => mine(u, id)); // só estes saem; os de outros treinadores ficam
        const fresh = ids.filter((id) => !seen.includes(id));
        if (!fresh.every((id) => ctx.athletes().some((a) => a.id === id && a.status === 'active') && mine(u, id))) return notFound();
        c.members = [...c.members.filter((id) => !mine(u, id) || ids.includes(id)), ...fresh];
        return { status: 200, body: cohortDto(c, u) };
      }
      if (!active(c)) return notFound();
      c.archivedAt = new Date().toISOString();
      return { status: 204 };
    }

    if (path === '/v1/wods') {
      if (req.method === 'GET') {
        if (!coach) return forbidden();
        const state = url.searchParams.get('state');
        if (state !== null && !['draft', 'published', 'archived'].includes(state)) return invalid();
        const rows = wods.filter((w) => state === null || w.state === state).sort((a, b) => (a.updatedAt === b.updatedAt ? (a.id < b.id ? 1 : -1) : a.updatedAt < b.updatedAt ? 1 : -1));
        const out = page(url, rows, listItem);
        return out ? { status: 200, body: out } : invalid();
      }
      if (req.method === 'POST') {
        if (!coach) return forbidden();
        const b = await readBody();
        if (!shapeOk(b)) return invalid();
        if (cohortGone(b.cohortId)) return notFound();
        const v = violations(b);
        if (v.length > 0) return ruleError(v);
        serial += 1;
        const now = new Date().toISOString();
        const w = { id: wodId(serial), ...fromBody(b), state: 'draft', publishedAt: null, authorId: u.id, createdAt: now, updatedAt: now };
        wods.push(w);
        return { status: 201, body: wodDto(w) };
      }
      return null;
    }
    const pdfRoute = /^\/v1\/wods\/([^/]+)\/pdf$/.exec(path);
    if (pdfRoute) return wodPdf(req, url, u, pdfRoute[1]);
    const wodRoute = /^\/v1\/wods\/([^/]+)(?:\/(publish|duplicate|board))?$/.exec(path);
    if (!wodRoute) return null;
    const sub = wodRoute[2];
    const method = req.method;
    if (!((method === 'GET' && (!sub || sub === 'board')) || (method === 'PUT' && !sub) || (method === 'POST' && (sub === 'publish' || sub === 'duplicate')))) return null;
    const isBoard = sub === 'board';
    if (isBoard ? !(coach || u.roles.athlete) : !coach) return forbidden();
    if (!UUID_I.test(wodRoute[1])) return invalid();
    const w = wods.find((x) => x.id === wodRoute[1]);
    if (!w || (isBoard && !coach && w.state !== 'published')) return notFound();
    if (method === 'GET' && !sub) return { status: 200, body: { wod: wodDto(w), conversions: conversions(w) } };
    if (isBoard) return { status: 200, body: board(w, u) };
    if (method === 'PUT') {
      const b = await readBody();
      if (!shapeOk(b)) return invalid();
      if (w.state !== 'draft') return notEditable();
      if (cohortGone(b.cohortId)) return notFound();
      const v = violations(b);
      if (v.length > 0) return ruleError(v);
      Object.assign(w, fromBody(b), { updatedAt: new Date().toISOString() });
      return { status: 200, body: wodDto(w) };
    }
    if (sub === 'duplicate') {
      serial += 1;
      const now = new Date().toISOString();
      const copy = {
        ...structuredClone(w), id: wodId(serial), title: `${w.title.slice(0, 80 - COPY_SUFFIX.length)}${COPY_SUFFIX}`, state: 'draft', publishedAt: null, authorId: u.id, createdAt: now, updatedAt: now,
      };
      copy.blocks = copy.blocks.map((bl) => ({ ...bl, id: randomUUID(), movements: bl.movements.map((m) => ({ ...m, id: randomUUID() })) }));
      wods.push(copy);
      return { status: 201, body: wodDto(copy) };
    }
    // Publicar: exige Idempotency-Key. A mesma chave com o mesmo pedido devolve a resposta guardada.
    const key = req.headers['idempotency-key'];
    if (typeof key !== 'string' || !UUID_I.test(key)) return err(422, 'VALIDATION_FAILED', 'Alguns dados estão inválidos. Confira os campos.');
    const b = await readBody();
    if (!b || typeof b !== 'object' || Array.isArray(b) || ('cohortId' in b && !nullOr(b.cohortId, (v) => typeof v === 'string' && UUID_I.test(v)))) return invalid();
    publishLog.push({ wodId: w.id, key });
    const hash = createHash('sha256').update(`${path} ${JSON.stringify(b)}`).digest('hex');
    const prior = idem.get(key);
    if (prior) return prior.hash === hash ? { status: prior.status, body: prior.body } : err(422, 'IDEMPOTENCY_KEY_REUSED', 'Esta chave já foi usada com outro pedido.');
    if (w.state !== 'draft') return notEditable();
    const target = 'cohortId' in b ? b.cohortId : w.cohortId;
    if (cohortGone(target)) return notFound();
    const v = violations(w);
    if (v.length > 0) return ruleError(v);
    w.cohortId = target; w.state = 'published'; w.publishedAt = new Date().toISOString(); w.updatedAt = w.publishedAt;
    const out = { status: 200, body: wodDto(w) };
    idem.set(key, { hash, ...out });
    if (dropNext) { dropNext = false; return { drop: true }; } // a resposta se perde, o WOD fica publicado
    return out;
  }
  /**
   * Rotas 81 e 82. O pedido entra em `pending`; a leitura seguinte com meta=1 já o mostra pronto, como um trabalho rápido.
   * O arquivo sai como `{ file }`, e o servidor principal escreve os bytes com `content-disposition`.
   */
  async function wodPdf(req, url, u, id) {
    const coach = u.roles.coach;
    if (!(req.method === 'GET' || (req.method === 'POST' && coach))) return req.method === 'POST' ? forbidden() : null;
    if (!coach && !u.roles.athlete) return forbidden();
    if (!UUID_I.test(id)) return invalid();
    const w = wods.find((x) => x.id === id);
    if (!w) return notFound();
    if (req.method === 'POST') {
      const key = req.headers['idempotency-key'];
      if (typeof key !== 'string' || !UUID_I.test(key)) return err(422, 'VALIDATION_FAILED', 'Alguns dados estão inválidos. Confira os campos.');
      if (w.state !== 'published') return err(409, 'CONFLICT', 'Só o WOD publicado tem PDF.');
      const cur = pdfs.get(id);
      if (cur && (cur.status === 'pending' || cur.status === 'rendering')) return { status: 202, body: { artifactId: cur.artifactId, status: cur.status } };
      const next = { artifactId: randomUUID(), status: 'pending', reads: 0 };
      pdfs.set(id, next);
      return { status: 202, body: { artifactId: next.artifactId, status: 'pending' } };
    }
    if (w.state !== 'published') return notFound();
    const p = pdfs.get(id);
    if (p?.status === 'pending' && ++p.reads > 1) p.status = 'ready';
    const ready = p?.status === 'ready';
    const fileName = `WOD_${w.title.normalize('NFD').replace(/[^A-Za-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 60) || 'Treino'}.pdf`;
    if (url.searchParams.get('meta') === '1') {
      return { status: 200, body: {
        artifactId: p?.artifactId ?? null, status: p?.status ?? 'none', fileName: ready ? fileName : null, pages: ready ? 1 : null,
        bytes: ready ? WOD_PDF.length : null, generatedAt: ready ? '2026-12-17T12:00:00.000Z' : null, failureCode: null, problems: [],
      } };
    }
    if (!ready) return err(409, 'PDF_NOT_READY', 'O PDF ainda não está pronto.');
    return { status: 200, file: { bytes: WOD_PDF, fileName } };
  }
  return { reset, control, handle };
}
