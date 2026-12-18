// Parte do servidor falso da HIST-ET-023: refeições do aluno vistas pelo treinador (rota 85), link da foto (rota 89) e bytes da foto
// pelo link assinado (rota 90, sem sessão). Responde no formato do contrato; src/test/mock-api.spec.ts confere isso. Só para teste.
// Faixa de ids própria: refeições …000002300xxx e fotos …000002310xxx.
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

const UUID_I = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const A = (n) => `0190a000-0000-7000-8000-0000000000${n}`;
export const MEAL = (n) => `0190a000-0000-7000-8000-000002300${String(n).padStart(3, '0')}`;
export const PHOTO = (n) => `0190a000-0000-7000-8000-000002310${String(n).padStart(3, '0')}`;
const TZ = 'America/Sao_Paulo';
/** JPEG de 24 x 16 px, sem metadados (como sai do reprocessamento da API). */
const JPEG = Buffer.from('/9j/4AAQSkZJRgABAQAASABIAAD/wAARCAAQABgDASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9sAQwAEBAQEBAQGBAQGCQYGBgkMCQkJCQwPDAwMDAwPEg8PDw8PDxISEhISEhISFRUVFRUVGRkZGRkcHBwcHBwcHBwc/9sAQwEEBQUHBwcMBwcMHRQQFB0dHR0dHR0dHR0dHR0dHR0dHR0dHR0dHR0dHR0dHR0dHR0dHR0dHR0dHR0dHR0dHR0d/90ABAAC/9oADAMBAAIRAxEAPwC9RRRX4qfrwUUUUAf/2Q==', 'base64');
const LINK_SECONDS = 300;

const dayIn = (ms) => new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(ms));
/** Hora local de São Paulo (UTC-3, sem horário de verão) num dia AAAA-MM-DD. */
const at = (day, hhmm) => new Date(`${day}T${hhmm}:00.000-03:00`).toISOString();
const shift = (day, delta) => { const d = new Date(`${day}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + delta); return d.toISOString().slice(0, 10); };

/**
 * `deps`: `apiError`, `body`, `athletes()`, `links()`, `consentList(id)`, `userById(id)` e `tenant` do servidor principal.
 * `otherPhoto(id)` (opcional, album HIST-ET-026): foto de outra finalidade `{ id, athleteId, deleted, kinds }`. Este bloco
 * continua o único dono das rotas 89 e 90; a regra de acesso segue a finalidade da foto (`kinds`).
 */
export function createMealsMock(deps) {
  let meals; let photos; let log; let expireNext; let secret;
  const reset = () => {
    secret = randomBytes(32); log = []; expireNext = false;
    const today = dayIn(Date.now());
    const meal = (n, day, hhmm, over = {}) => ({ id: MEAL(n), athleteId: A('d2'), eatenAt: at(day, hhmm), kind: 'lunch', description: 'Refeição de exemplo', kcal: null, proteinG: null, carbsG: null, fatG: null, confirmed: true, source: 'manual', photoId: null, rev: 1, ...over });
    meals = [
      meal(1, today, '07:00', { kind: 'breakfast', description: 'Pão integral com ovo e café sem açúcar', kcal: 420, proteinG: 22, carbsG: 45.5, fatG: 14 }),
      meal(2, today, '12:30', { description: 'Arroz, feijão, frango grelhado e salada', kcal: 650, proteinG: 42, carbsG: 80, fatG: 15.5, photoId: PHOTO(1) }),
      meal(3, today, '16:00', { kind: 'snack', description: 'Fruta da estação' }), // confirmada sem valor
      meal(4, today, '20:00', { kind: 'dinner', description: 'Sopa de legumes', kcal: 300, proteinG: 10, carbsG: 40, fatG: 8, confirmed: false, source: 'ai' }), // fora do resumo
      meal(5, shift(today, -1), '23:30', { kind: 'other', description: 'Ceia da véspera', kcal: 150, proteinG: 5, carbsG: 20, fatG: 4 }), // em UTC já é o dia seguinte
    ];
    photos = new Map([[PHOTO(1), { id: PHOTO(1), athleteId: A('d2'), deleted: false }]]);
  };
  reset();

  const json = (res, status, b, headers = {}) => { res.writeHead(status, { 'content-type': 'application/json', ...headers }); res.end(JSON.stringify(b)); };
  const err = (res, status, code, message, details = []) => { const e = deps.apiError(code, message); e.error.details = details; json(res, status, e); };
  const notFound = (res) => err(res, 404, 'NOT_FOUND', 'Não encontramos o que você procura.');
  const MEAL_KINDS = ['health', 'health_diary'];
  const photoOf = (id) => photos.get(id) ?? deps.otherPhoto?.(id) ?? null;
  const missingKinds = (athleteId, kinds) => kinds.filter((k) => { const c = deps.consentList(athleteId).find((x) => x.kind === k); return !(c && c.state === 'granted' && !c.stale); });
  /** Só o treinador com vínculo ativo lê. Devolve o erro já enviado, ou null se pode ler. */
  const gate = (res, u, athleteId, kinds = MEAL_KINDS) => {
    if (u?.roles?.coach !== true) { err(res, 403, 'FORBIDDEN', 'Você não tem permissão para fazer isto.'); return true; } // administrador sem papel de treinador nunca lê
    if (!deps.athletes().some((a) => a.id === athleteId) || deps.links().get(athleteId)?.coachId !== u.id) { notFound(res); return true; }
    const missing = missingKinds(athleteId, kinds);
    if (missing.length) { err(res, 403, 'CONSENT_REQUIRED', 'Falta a autorização do aluno.', [{ kinds: missing }]); return true; }
    return false;
  };
  const dto = (m) => ({ id: m.id, eatenAt: m.eatenAt, kind: m.kind, description: m.description, kcal: m.kcal, proteinG: m.proteinG, carbsG: m.carbsG, fatG: m.fatG,
    confirmed: m.confirmed, source: m.source, photoId: m.photoId && !photos.get(m.photoId)?.deleted ? m.photoId : null, rev: m.rev, analysis: null }); // o treinador nunca vê a análise
  const round1 = (n) => Math.round(n * 10) / 10;

  function summaryRoute(res, athleteId, url, u) {
    if (!UUID_I.test(athleteId)) return notFound(res);
    const date = url.searchParams.get('date');
    if (date === null || !/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(`${date}T00:00:00Z`))) return err(res, 400, 'VALIDATION_FAILED', 'Dados inválidos.');
    if (gate(res, u, athleteId)) return;
    const items = meals.filter((m) => m.athleteId === athleteId && dayIn(Date.parse(m.eatenAt)) === date).sort((x, y) => (x.eatenAt < y.eatenAt ? -1 : 1));
    const ok = items.filter((m) => m.confirmed);
    const sum = (k) => ok.reduce((s, m) => s + (m[k] ?? 0), 0);
    return json(res, 200, {
      date, timezone: TZ, totals: { kcal: sum('kcal'), proteinG: round1(sum('proteinG')), carbsG: round1(sum('carbsG')), fatG: round1(sum('fatG')) },
      confirmedCount: ok.length, withoutValueCount: ok.filter((m) => m.kcal === null && m.proteinG === null && m.carbsG === null && m.fatG === null).length,
      items: items.map(dto),
    });
  }
  const sign = (photoId, userId, exp) => createHmac('sha256', secret).update(`photo.${photoId}.${deps.tenant}.${userId}.${exp}`).digest('hex');

  function linkRoute(res, photoId, u) {
    if (!UUID_I.test(photoId)) return err(res, 400, 'VALIDATION_FAILED', 'Dados inválidos.');
    const p = photoOf(photoId);
    log.push({ route: 'link', photoId });
    if (!p || p.deleted) return notFound(res);
    if (gate(res, u, p.athleteId, p.kinds ?? MEAL_KINDS)) return;
    const exp = Math.floor(Date.now() / 1000) + LINK_SECONDS;
    return json(res, 200, { url: `/v1/photos/${photoId}/content?exp=${exp}&u=${deps.tenant}.${u.id}&sig=${sign(photoId, u.id, exp)}`, expiresAt: new Date(exp * 1000).toISOString() });
  }

  function contentRoute(req, res, photoId, url) {
    log.push({ route: 'content', photoId, authorization: typeof req.headers.authorization === 'string' });
    const exp = url.searchParams.get('exp') ?? ''; const uq = url.searchParams.get('u') ?? ''; const sig = url.searchParams.get('sig') ?? '';
    const [tenant, userId] = uq.split('.');
    if (!UUID_I.test(photoId) || !/^\d{1,12}$/.test(exp) || !/^[0-9a-f]{64}$/.test(sig) || tenant !== deps.tenant || !UUID_I.test(userId ?? '')) return notFound(res);
    const want = Buffer.from(sign(photoId, userId, exp), 'hex'); const got = Buffer.from(sig, 'hex');
    if (want.length !== got.length || !timingSafeEqual(want, got)) return notFound(res); // assinatura errada: sempre 404
    if (expireNext || Number(exp) < Math.floor(Date.now() / 1000)) { expireNext = false; return err(res, 410, 'LINK_EXPIRED', 'O link expirou. Peça um novo.'); }
    const p = photoOf(photoId);
    const user = deps.userById(userId);
    if (!p || p.deleted || !user) return notFound(res);
    if (gate(res, user, p.athleteId, p.kinds ?? MEAL_KINDS)) return; // a checagem de acesso se repete a cada abertura
    res.writeHead(200, { 'content-type': 'image/jpeg', 'content-length': String(JPEG.length), 'cache-control': 'private, no-store', 'x-content-type-options': 'nosniff' });
    return res.end(JPEG);
  }

  /** Controles do teste (não existem no contrato). Devolve `true` se tratou. */
  async function control(req, res, path) {
    if (!['/__test/meals-log', '/__test/meals-expire-next', '/__test/meals-delete-photo'].includes(path)) return false;
    if (req.method === 'GET' && path === '/__test/meals-log') { json(res, 200, log); return true; }
    const b = (await deps.body(req)) ?? {};
    if (path === '/__test/meals-expire-next') expireNext = b.on !== false;
    if (path === '/__test/meals-delete-photo') { const p = photos.get(b.photoId ?? PHOTO(1)); if (p) p.deleted = true; }
    json(res, 200, { ok: true });
    return true;
  }
  /** Rota 90: sem sessão, só pelo link assinado. Devolve `true` se tratou. */
  function handlePublic(req, res, path, url) {
    const m = /^\/v1\/photos\/([^/]+)\/content$/.exec(path);
    if (m && req.method === 'GET') { contentRoute(req, res, m[1], url); return true; }
    return false;
  }
  /** Rotas 85 e 89. Devolve `true` se tratou. */
  function handle(req, res, path, url, u) {
    let m = /^\/v1\/athletes\/([^/]+)\/meals\/summary$/.exec(path);
    if (m && req.method === 'GET') { summaryRoute(res, m[1], url, u); return true; }
    m = /^\/v1\/photos\/([^/]+)\/link$/.exec(path);
    if (m && req.method === 'GET') { linkRoute(res, m[1], u); return true; }
    return false;
  }
  return { reset, control, handle, handlePublic };
}
