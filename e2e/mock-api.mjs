// Servidor falso da API para os testes (porta 4317). Só para teste.
// Responde no formato do contrato (contract/openapi.json); src/test/mock-api.spec.ts confere isso.
import { createHash, randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import { createHealthMock } from './mock-health.mjs';
import { createCatalogMock } from './catalog-mock.mjs'; // catalog
import { createWeeksMock } from './weeks-mock.mjs'; // weeks (HIST-ET-013 e 015)
import { createWeekReviewMock } from './week-review-mock.mjs'; // week-review
import { createS4Mock } from './s4-mock.mjs'; // s4: PDF da semana e sessões (HIST-ET-017 e 018)
import { createWodsMock } from './wods-mock.mjs'; // wods
import { createMealsMock } from './meals-mock.mjs'; // meals (HIST-ET-023)
import { createAlbumMock } from './album-mock.mjs'; // album (HIST-ET-026)
import { createMeasurementsMock } from './measurements-mock.mjs'; // measurements (HIST-ET-025)
import { createClosingMock } from './closing-mock.mjs'; // closing (HIST-ET-028)

const TENANT = '0190a000-0000-7000-8000-000000000001';
const PASSWORD = 'senha-de-teste-10';
const TERMS = [
  { docKind: 'terms', version: 1, bodyPt: 'Termos de uso de exemplo, versão 1.', publishedAt: '2026-12-01T12:00:00.000Z' },
  { docKind: 'privacy', version: 1, bodyPt: 'Aviso de privacidade de exemplo, versão 1.', publishedAt: '2026-12-01T12:00:00.000Z' },
];
/** Rota 103: aviso de privacidade público (NoticeDto). Contato fictício do encarregado. */
const PRIVACY_NOTICE = {
  version: '2026-12-01', updatedAt: '2026-12-01',
  contact: { name: 'Encarregada Exemplo', email: 'privacidade@exemplo.test' },
  sections: [
    { title: 'Quem trata os seus dados', body: 'A equipe que convidou você trata os dados de treino.' },
    { title: 'Seus direitos', body: 'Você pode pedir uma cópia dos dados e a exclusão da conta.' },
  ],
  consents: [
    { kind: 'health', label: 'Saúde', description: 'Dor e lesão no treino.' },
    { kind: 'health_diary', label: 'Diário de saúde', description: 'Sono e cansaço.' },
    { kind: 'meal_ai', label: 'Análise de refeição', description: 'Foto da refeição analisada por IA.' },
    { kind: 'album', label: 'Álbum', description: 'Fotos de evolução.' },
    { kind: 'album_coach', label: 'Álbum com o treinador', description: 'O treinador vê o álbum.' },
    { kind: 'bodyfat', label: 'Gordura corporal', description: 'Estimativa de gordura.' },
  ],
};
const USERS = {
  'aluno@exemplo.test': { id: '0190a000-0000-7000-8000-0000000000a1', name: 'Aluno Exemplo', roles: { admin: false, coach: true, athlete: false }, pending: false, others: 2 },
  'termos@exemplo.test': { id: '0190a000-0000-7000-8000-0000000000a2', name: 'Pessoa Exemplo', roles: { admin: false, coach: true, athlete: false }, pending: true, others: 0 },
  'solo@exemplo.test': { id: '0190a000-0000-7000-8000-0000000000a3', name: 'Treinador Exemplo', roles: { admin: true, coach: false, athlete: false }, pending: false, others: 0 },
  'admin@exemplo.test': { id: '0190a000-0000-7000-8000-0000000000a4', name: 'Administrador Exemplo', roles: { admin: true, coach: false, athlete: false }, pending: false, others: 0 },
  'bloqueado@exemplo.test': null,
  'aluno-app@exemplo.test': { id: '0190a000-0000-7000-8000-0000000000a5', name: 'Aluna Exemplo', roles: { admin: false, coach: false, athlete: true }, pending: false, others: 0 }, // catalog: só aluno, sem acesso ao catálogo
};
const COACH_ID = '0190a000-0000-7000-8000-0000000000c1';
const COACH2_ID = '0190a000-0000-7000-8000-0000000000c2';
const ATHLETE_NO_COACH = '0190a000-0000-7000-8000-0000000000d4';
const ACTIONS = ['auth.login', 'auth.login_failed', 'auth.logout', 'auth.password_reset', 'user.role_change', 'user.disable', 'link.change', 'invite.create', 'invite.accept', 'week.approve', 'week.change_decision', 'consent.grant', 'consent.decline', 'consent.revoke', 'access.health_read', 'access.photo_view', 'export.request', 'export.download', 'account.erase', 'flag.change', 'authz.denied', 'ai.call', 'team.update'];
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const roles3 = (admin, coach, athlete) => ({ admin, coach, athlete });
const seedTeamUsers = () => [
  { id: '0190a000-0000-7000-8000-0000000000d1', name: 'Aluno Um Exemplo', email: 'aluno1@exemplo.test', roles: roles3(false, false, true), status: 'active', lastLoginAt: null },
  { id: COACH_ID, name: 'Treinador Exemplo', email: 'treinador@exemplo.test', roles: roles3(false, true, false), status: 'active', lastLoginAt: '2026-12-16T12:00:00.000Z' },
  { id: COACH2_ID, name: 'Treinador Dois Exemplo', email: 'treinador2@exemplo.test', roles: roles3(false, true, false), status: 'active', lastLoginAt: null },
  { id: USERS['admin@exemplo.test'].id, name: 'Administrador Exemplo', email: 'admin@exemplo.test', roles: roles3(true, false, false), status: 'active', lastLoginAt: '2026-12-17T12:00:00.000Z' },
];

// Mesma regra de contraste da API (WCAG): texto sobre a cor >= 4,5 e cor sobre o fundo escuro >= 3,0.
const lin = (c) => { const v = c / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
const lum = (hex) => { const n = parseInt(hex.slice(1), 16); return 0.2126 * lin((n >> 16) & 255) + 0.7152 * lin((n >> 8) & 255) + 0.0722 * lin(n & 255); };
const ratio = (a, b) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
const contrastOk = (hex) => { const l = lum(hex); return Math.max(ratio(1, l), ratio(0, l)) >= 4.5 && ratio(l, lum('#101012')) >= 3.0; };
const maskEmail = (e) => `${e[0]}***@${e.split('@')[1]}`;
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const A = (n) => `0190a000-0000-7000-8000-0000000000${n}`;
const seedAthletes = () => [
  { id: A('d1'), name: 'Aluno Um Exemplo', email: 'aluno1@exemplo.test', status: 'active', coachId: COACH_ID },
  { id: A('d2'), name: 'Bruna Exemplo', email: 'bruna@exemplo.test', status: 'active', coachId: USERS['aluno@exemplo.test'].id },
  { id: A('d3'), name: 'Carlos Exemplo', email: 'carlos@exemplo.test', status: 'active', coachId: USERS['aluno@exemplo.test'].id },
  { id: ATHLETE_NO_COACH, name: 'Diana Exemplo', email: 'diana@exemplo.test', status: 'active', coachId: null },
  { id: A('d5'), name: 'Eduardo Exemplo', email: 'eduardo@exemplo.test', status: 'disabled', coachId: COACH_ID },
];
const seedAudit = () => {
  const admin = USERS['admin@exemplo.test'].id;
  const row = (n, occurredAt, action, actorUserId, subjectUserId, meta) => ({ id: A(`e${n}`), occurredAt, action, actorUserId, objectType: null, objectId: null, subjectUserId, meta });
  return [
    row(1, '2026-12-17T11:00:00.000Z', 'authz.denied', USERS['aluno@exemplo.test'].id, A('d1'), { rule: 'access:athlete.summary', method: 'GET', route: '/v1/athletes/:athleteId' }),
    row(2, '2026-12-15T12:00:00.000Z', 'auth.login', admin, null, { client: 'web', sessionId: A('f1') }),
    row(3, '2026-12-10T15:00:00.000Z', 'link.change', admin, A('d1'), { fromCoachId: null, toCoachId: COACH_ID }),
    row(4, '2026-12-10T10:00:00.000Z', 'link.change', admin, A('d2'), { fromCoachId: COACH_ID, toCoachId: USERS['aluno@exemplo.test'].id }),
    row(5, '2026-12-01T12:00:00.000Z', 'auth.login_failed', null, null, { client: 'web', locked: false }),
    row(6, '2026-11-20T12:00:00.000Z', 'team.update', admin, null, { fields: ['name'] }),
  ];
};
const unb64 = (c) => { try { return JSON.parse(Buffer.from(c, 'base64url').toString('utf8')); } catch { return null; } };

export function createMockApi() {
  let sessions; // token -> { id, email, client, label, lastUsedAt, revoked }
  let accepted; // email -> Set('kind:version')
  let outage;
  let team; // equipe da sessão
  let teamUsers; // usuários da equipe, do mais novo para o mais antigo
  let dyn; // email -> usuário criado pelo aceite de convite
  let invites; // convites, do mais novo para o mais antigo; `secret` nunca sai nas respostas
  let resetTokens; // token -> e-mail
  let idem; // chave -> { hash, status, body }
  let idemLog; // chaves recebidas, para o teste conferir
  let dropNext;
  let athletes; // alunos da equipe
  let links; // alunoId -> vínculo ativo { id, athleteId, coachId, startedAt, endedAt }
  let audit; // linhas de auditoria
  let conflictNext;
  let health; // autorizações, ficha, marcas, lesões e chaves (e2e/mock-health.mjs)
  const catalog = createCatalogMock(); // catalog
  const weeks = createWeeksMock({ athletes: () => athletes, links: () => links, consents: (id) => health.consentList(id), profileMissing: (id) => health.profileMissing(id) }); // weeks
  let weekReview; // week-review (criado depois de `body`)
  let s4; // s4: PDF da semana, sessões e alertas de dor (e2e/s4-mock.mjs)
  const wods = createWodsMock({ catalog, athletes: () => athletes, links: () => links }); // wods
  let meals; // meals (HIST-ET-023): refeições, link e bytes da foto (e2e/meals-mock.mjs)
  let album; // album (HIST-ET-026): lista do álbum (rota 93); a foto abre pelas rotas 89 e 90 de meals
  let measurements; // measurements (HIST-ET-025): rota 92 (e2e/measurements-mock.mjs)
  let closing; // closing (HIST-ET-028): rotas 24 e 26 (e2e/closing-mock.mjs)
  const reset = () => {
    sessions = new Map(); accepted = new Map(); outage = false;
    team = { id: TENANT, name: 'Equipe Exemplo', accentHex: null, timezone: 'America/Sao_Paulo' };
    teamUsers = seedTeamUsers(); dyn = new Map(); invites = []; resetTokens = new Map(); idem = new Map(); idemLog = []; dropNext = false;
    athletes = seedAthletes(); audit = seedAudit(); conflictNext = false;
    catalog.reset(); // catalog
    weeks.reset(); // weeks
    weekReview?.reset(); // week-review
    links = new Map(athletes.filter((a) => a.coachId).map((a, i) => [a.id, { id: A(`b${i}`), athleteId: a.id, coachId: a.coachId, startedAt: '2026-12-01T12:00:00.000Z', endedAt: null }]));
    health?.reset();
    s4?.reset(); // s4
    wods.reset(); // wods
    meals?.reset(); // meals (HIST-ET-023)
    album?.reset(); // album (HIST-ET-026)
    measurements?.reset(); // measurements (HIST-ET-025)
    closing?.reset(); // closing (HIST-ET-028)
  };
  reset();

  const apiError = (code, message, retryAfterSec = null) => ({ error: { code, message, details: [], requestId: 'req-mock', retryAfterSec } });
  const send = (res, status, body, headers = {}) => {
    if (status === 204 || status === 202) { res.writeHead(status, headers); return res.end(); }
    res.writeHead(status, { 'content-type': 'application/json', ...headers });
    res.end(JSON.stringify(body));
  };
  const addSession = (email, client, label) => {
    const token = `${TENANT}.token-falso-de-teste-${randomUUID().replaceAll('-', '')}`;
    sessions.set(token, { id: randomUUID(), email, client, label, lastUsedAt: new Date().toISOString(), revoked: false });
    return token;
  };
  const userOf = (email) => USERS[email] ?? dyn.get(email);
  const mint = (kind) => `${TENANT}.${kind}-falso-de-teste-${randomUUID().replaceAll('-', '')}`;
  const stateOf = (i) => (i.usedAt ? 'used' : i.revokedAt ? 'revoked' : Date.parse(i.expiresAt) < Date.now() ? 'expired' : 'open');
  const publicInvite = (i) => ({ id: i.id, email: i.email, roles: i.roles, coachId: i.coachId, state: stateOf(i), createdAt: i.createdAt, expiresAt: i.expiresAt, usedAt: i.usedAt, revokedAt: i.revokedAt });
  const newInvite = (email, roles, coachId) => {
    const now = Date.now();
    const i = { id: randomUUID(), email, roles, coachId: coachId ?? null, createdAt: new Date(now).toISOString(), expiresAt: new Date(now + 72 * 3_600_000).toISOString(), usedAt: null, revokedAt: null, secret: mint('convite') };
    invites.unshift(i);
    return i;
  };
  const emailKnown = (email) => Boolean(USERS[email]) || dyn.has(email) || teamUsers.some((t) => t.email === email);
  const page = (list, url, map) => {
    const limit = Math.min(Math.max(Number(url.searchParams.get('limit') ?? 50) || 50, 1), 100);
    const at = url.searchParams.get('cursor') ? (unb64(url.searchParams.get('cursor'))?.at ?? 0) : 0;
    const items = list.slice(at, at + limit).map(map);
    return { items, nextCursor: at + limit < list.length ? b64({ at: at + limit }) : null };
  };
  const pendingOf = (email) => {
    if (!USERS[email]?.pending) return [];
    const done = accepted.get(email) ?? new Set();
    return TERMS.filter((t) => !done.has(`${t.docKind}:${t.version}`));
  };
  const nameOf = (id) => {
    if (!id) return null;
    const t = teamUsers.find((x) => x.id === id) ?? athletes.find((x) => x.id === id) ?? Object.values(USERS).find((x) => x && x.id === id) ?? [...dyn.values()].find((x) => x.id === id);
    return t?.name ?? null;
  };
  const coachRef = (a) => { const l = links.get(a.id); return l ? { id: l.coachId, name: nameOf(l.coachId) ?? 'Treinador removido' } : null; };
  const body = (req) => new Promise((resolve) => {
    let raw = '';
    req.on('data', (c) => { raw += c; });
    req.on('end', () => { try { resolve(raw ? JSON.parse(raw) : {}); } catch { resolve(null); } });
  });
  weekReview = createWeekReviewMock({ send, body, exercise: (id) => catalog.find(id) }); // week-review
  health = createHealthMock({ send, apiError, body, page, exercise: (id) => catalog.find(id), athletes: () => athletes, links: () => links });
  s4 = createS4Mock({ apiError, body, page, athletes: () => athletes, links: () => links, consentList: (id) => health.consentList(id) }); // s4
  meals = createMealsMock({ apiError, body, athletes: () => athletes, links: () => links, consentList: (id) => health.consentList(id), tenant: TENANT, // meals (HIST-ET-023)
    userById: (id) => Object.values(USERS).find((x) => x?.id === id) ?? [...dyn.values()].find((x) => x.id === id) ?? null,
    otherPhoto: (id) => album.photo(id) }); // album (HIST-ET-026)
  album = createAlbumMock({ apiError, body, athletes: () => athletes, links: () => links, consentList: (id) => health.consentList(id) }); // album (HIST-ET-026)
  measurements = createMeasurementsMock({ apiError, body, athletes: () => athletes, links: () => links, consentList: (id) => health.consentList(id) }); // measurements (HIST-ET-025)
  closing = createClosingMock({ apiError, body, actions: ACTIONS, audit: () => audit, // closing (HIST-ET-028)
    rolesOf: (id) => { const r = (teamUsers.find((t) => t.id === id) ?? Object.values(USERS).find((x) => x?.id === id))?.roles; return r ? Object.keys(r).filter((k) => r[k]).join(',') : ''; } });

  const server = createServer(async (req, res) => {
    const url = new URL(req.url ?? '/', 'http://x');
    const path = url.pathname;
    if (req.method === 'GET' && path === '/healthz') return send(res, 200, { ok: true });

    // Controle do teste (não existe no contrato).
    if (req.method === 'POST' && path === '/__test/reset') { reset(); return send(res, 200, { ok: true }); }
    if (req.method === 'POST' && path === '/__test/revoke') { for (const s of sessions.values()) s.revoked = true; return send(res, 200, { ok: true }); }
    if (req.method === 'POST' && path === '/__test/mint-invite') { // cria um convite e devolve o código (só o teste vê)
      const b = (await body(req)) ?? {};
      const i = newInvite(b.email ?? `convite-${invites.length + 1}@exemplo.test`, b.roles ?? roles3(false, true, false), b.coachId);
      if (b.expired) i.expiresAt = new Date(Date.now() - 1000).toISOString();
      return send(res, 200, { token: i.secret, id: i.id });
    }
    if (req.method === 'POST' && path === '/__test/mint-reset') { const t = mint('redefinicao'); resetTokens.set(t, 'aluno@exemplo.test'); return send(res, 200, { token: t }); }
    if (req.method === 'POST' && path === '/__test/team') { const b = (await body(req)) ?? {}; if ('accentHex' in b) team.accentHex = b.accentHex; if (typeof b.name === 'string') team.name = b.name; return send(res, 200, { ok: true }); }
    if (req.method === 'POST' && path === '/__test/drop-next') { dropNext = true; return send(res, 200, { ok: true }); }
    if (req.method === 'GET' && path === '/__test/idempotency') return send(res, 200, idemLog);
    if (req.method === 'GET' && path === '/__test/invite-count') return send(res, 200, { count: invites.length });
    if (req.method === 'POST' && path === '/__test/seed-athletes') { // acrescenta N alunos ativos sem treinador
      const n = Number((await body(req))?.count ?? 0);
      for (let i = 0; i < n; i += 1) athletes.push({ id: randomUUID(), name: `Aluno Lote ${String(i + 1).padStart(3, '0')}`, email: `lote${i + 1}@exemplo.test`, status: 'active', coachId: null });
      return send(res, 200, { ok: true });
    }
    if (req.method === 'POST' && path === '/__test/seed-audit') { // acrescenta N linhas antigas, uma por minuto
      const n = Number((await body(req))?.count ?? 0);
      for (let i = 0; i < n; i += 1) audit.push({ id: randomUUID(), occurredAt: new Date(Date.UTC(2026, 9, 1, 12, i)).toISOString(), action: 'auth.logout', actorUserId: USERS['admin@exemplo.test'].id, objectType: null, objectId: null, subjectUserId: null, meta: { sessionId: randomUUID() } });
      return send(res, 200, { ok: true });
    }
    if (req.method === 'POST' && path === '/__test/conflict-next') { conflictNext = true; return send(res, 200, { ok: true }); }
    if (req.method === 'POST' && path === '/__test/disable-user') { const id = (await body(req))?.id; const t = teamUsers.find((x) => x.id === id); if (t) t.status = 'disabled'; return send(res, 200, { ok: true }); }
    if (path.startsWith('/__test/week-') && (await weekReview.control(req, res, path))) return; // week-review
    if (path.startsWith('/__test/') && (await health.control(req, res, path, url))) return; // controles de autorizações, ficha, marcas e lesões
    { // catalog
      const c = await catalog.control(req, path, () => body(req));
      if (c) return send(res, c.status, c.body);
    }
    { // weeks: controles do teste
      const c = await weeks.control(req, path, () => body(req));
      if (c) return send(res, c.status, c.body);
    }
    if (path.startsWith('/__test/') && (await s4.control(req, res, path))) return; // s4: controles do PDF, das sessões e dos alertas
    { // wods
      const c = await wods.control(req, path, () => body(req));
      if (c) return send(res, c.status, c.body);
    }
    if (path.startsWith('/__test/meals-') && (await meals.control(req, res, path))) return; // meals (HIST-ET-023)
    if (path.startsWith('/__test/album-') && (await album.control(req, res, path))) return; // album (HIST-ET-026)
    if (path.startsWith('/__test/measurements-') && (await measurements.control(req, res, path))) return; // measurements (HIST-ET-025)
    if (path.startsWith('/__test/closing-') && (await closing.control(req, res, path))) return; // closing (HIST-ET-028)
    if (req.method === 'POST' && path === '/__test/outage') { outage = (await body(req))?.on === true; return send(res, 200, { ok: true }); }

    if (req.method === 'POST' && path === '/v1/auth/login') {
      const b = await body(req);
      const email = typeof b?.email === 'string' ? b.email.trim().toLowerCase() : '';
      if (email === 'bloqueado@exemplo.test') {
        return send(res, 401, apiError('AUTH_INVALID_CREDENTIALS', 'E-mail ou senha incorretos.', 899), { 'retry-after': '899' });
      }
      const u = userOf(email);
      if (!u || b.password !== PASSWORD || !['web', 'mobile'].includes(b.client)) {
        if (b === null || typeof b.email !== 'string' || typeof b.password !== 'string' || !['web', 'mobile'].includes(b.client)) {
          return send(res, 400, apiError('VALIDATION_FAILED', 'Dados inválidos.'));
        }
        return send(res, 401, apiError('AUTH_INVALID_CREDENTIALS', 'E-mail ou senha incorretos.'));
      }
      const label = typeof b.deviceLabel === 'string' && b.deviceLabel.length <= 80 ? b.deviceLabel : 'Navegador de teste';
      const token = addSession(email, 'web', label);
      for (let i = 0; i < u.others; i += 1) addSession(email, i % 2 === 0 ? 'mobile' : 'web', i % 2 === 0 ? 'Celular Exemplo' : 'Notebook Exemplo');
      return send(res, 200, { token, user: { id: u.id, name: u.name, email, roles: u.roles }, team: { name: team.name, accentHex: team.accentHex } });
    }
    if (req.method === 'POST' && path === '/v1/auth/password-reset/request') {
      const b = await body(req);
      if (!b || typeof b.email !== 'string' || b.email.length < 1 || b.email.length > 254) return send(res, 400, apiError('VALIDATION_FAILED', 'Dados inválidos.'));
      const email = b.email.trim().toLowerCase();
      if (userOf(email)) resetTokens.set(mint('redefinicao'), email); // com e sem cadastro a resposta é a mesma
      return send(res, 202);
    }
    if (req.method === 'POST' && path === '/v1/auth/password-reset/confirm') {
      const b = await body(req);
      if (!b || typeof b.token !== 'string' || b.token.length < 1 || b.token.length > 200 || typeof b.newPassword !== 'string' || b.newPassword.length > 128) return send(res, 400, apiError('VALIDATION_FAILED', 'Dados inválidos.'));
      if (!resetTokens.has(b.token)) return send(res, 410, apiError('TOKEN_INVALID', 'Este link não vale mais. Peça um novo.'));
      if (b.newPassword.length < 10) return send(res, 422, apiError('PASSWORD_WEAK', 'A senha precisa ter de 10 a 128 caracteres.'));
      resetTokens.delete(b.token);
      return send(res, 204);
    }
    if (req.method === 'POST' && path === '/v1/auth/invites/inspect') {
      const b = await body(req);
      if (!b || typeof b.token !== 'string' || b.token.length < 1 || b.token.length > 200) return send(res, 400, apiError('VALIDATION_FAILED', 'Dados inválidos.'));
      const i = invites.find((x) => x.secret === b.token);
      if (!i || stateOf(i) !== 'open') return send(res, 410, apiError('TOKEN_INVALID', 'Este link não vale mais. Peça um novo.'));
      return send(res, 200, { teamName: team.name, roles: i.roles, emailMasked: maskEmail(i.email), documents: TERMS.map((t) => ({ docKind: t.docKind, version: t.version, bodyPt: t.bodyPt })) });
    }
    if (req.method === 'POST' && path === '/v1/auth/invites/accept') {
      const b = await body(req);
      const okBody = b && typeof b.token === 'string' && b.token.length >= 1 && b.token.length <= 200 && typeof b.name === 'string' && b.name.length >= 1 && b.name.length <= 120
        && typeof b.password === 'string' && b.password.length <= 128 && Array.isArray(b.acceptedDocs) && ['web', 'mobile'].includes(b.client);
      if (!okBody) return send(res, 400, apiError('VALIDATION_FAILED', 'Dados inválidos.'));
      const i = invites.find((x) => x.secret === b.token);
      if (!i || stateOf(i) !== 'open') return send(res, 410, apiError('TOKEN_INVALID', 'Este link não vale mais. Peça um novo.'));
      const sent = new Set(b.acceptedDocs.map((d) => `${d.docKind}:${d.version}`));
      if (!TERMS.every((t) => sent.has(`${t.docKind}:${t.version}`))) return send(res, 422, apiError('VALIDATION_FAILED', 'Alguns dados estão inválidos. Confira os campos.'));
      if (i.roles.athlete) {
        if (typeof b.birthDate !== 'string') return send(res, 422, apiError('VALIDATION_FAILED', 'Alguns dados estão inválidos. Confira os campos.'));
        if (Date.parse(b.birthDate) > Date.now() - 18 * 365.25 * 86_400_000) return send(res, 422, apiError('AGE_UNDER_18', 'Esta versão atende só maiores de 18 anos.'));
      }
      if (b.password.length < 10) return send(res, 422, apiError('PASSWORD_WEAK', 'A senha precisa ter de 10 a 128 caracteres.'));
      if (emailKnown(i.email)) return send(res, 409, apiError('EMAIL_IN_USE', 'Não foi possível usar este e-mail.'));
      const user = { id: randomUUID(), name: b.name, roles: i.roles, pending: false, others: 0 };
      dyn.set(i.email, user);
      teamUsers.unshift({ id: user.id, name: b.name, email: i.email, roles: i.roles, status: 'active', lastLoginAt: new Date().toISOString() });
      i.usedAt = new Date().toISOString();
      const label = typeof b.deviceLabel === 'string' && b.deviceLabel.length <= 80 ? b.deviceLabel : 'Navegador de teste';
      return send(res, 201, { token: addSession(i.email, b.client, label), user: { id: user.id, name: user.name, email: i.email, roles: user.roles }, team: { name: team.name, accentHex: team.accentHex } });
    }
    if (path === '/healthz' || !path.startsWith('/v1/')) return send(res, 404, apiError('NOT_FOUND', 'Rota inexistente.'));

    if (meals.handlePublic(req, res, path, url)) return; // meals (HIST-ET-023): rota 90 abre só pelo link assinado, sem sessão
    if (req.method === 'GET' && path === '/v1/privacy/notice') { // rota 103: pública, sem Authorization
      if (outage) return send(res, 500, apiError('INTERNAL', 'Erro interno.'));
      return send(res, 200, PRIVACY_NOTICE, { 'cache-control': 'public, max-age=300' });
    }
    // Daqui em diante a rota exige sessão aberta.
    const token = /^Bearer (.+)$/.exec(req.headers.authorization ?? '')?.[1];
    const s = token ? sessions.get(token) : undefined;
    if (!s) return send(res, 401, apiError('AUTH_REQUIRED', 'Entre na sua conta para continuar.'));
    if (s.revoked) return send(res, 401, apiError('AUTH_SESSION_REVOKED', 'Sua sessão foi encerrada.'));
    if (outage) return send(res, 500, apiError('INTERNAL', 'Erro interno.'));
    const u = userOf(s.email);
    s.lastUsedAt = new Date().toISOString();
    const open = [...sessions.entries()].filter(([, v]) => v.email === s.email && !v.revoked);

    if (req.method === 'POST' && path === '/v1/auth/logout') { s.revoked = true; return send(res, 204); }
    if (req.method === 'GET' && path === '/v1/me') {
      return send(res, 200, {
        user: { id: u.id, name: u.name, email: s.email, roles: u.roles }, roles: u.roles,
        team: { name: team.name, accentHex: team.accentHex },
        termsPending: pendingOf(s.email).map((t) => ({ docKind: t.docKind, version: t.version })),
      });
    }
    if (req.method === 'GET' && path === '/v1/me/sessions') {
      return send(res, 200, open.map(([t, v]) => ({ id: v.id, client: v.client, deviceLabel: v.label, lastUsedAt: v.lastUsedAt, current: t === token })));
    }
    if (req.method === 'DELETE' && path === '/v1/me/sessions') {
      for (const [t, v] of open) if (t !== token) v.revoked = true;
      return send(res, 204);
    }
    const one = /^\/v1\/me\/sessions\/([^/]+)$/.exec(path);
    if (req.method === 'DELETE' && one) {
      if (!/^[0-9a-f-]{36}$/.test(one[1])) return send(res, 400, apiError('VALIDATION_FAILED', 'Dados inválidos.'));
      const hit = open.find(([, v]) => v.id === one[1]);
      if (!hit) return send(res, 404, apiError('NOT_FOUND', 'Não encontrado.'));
      hit[1].revoked = true;
      return send(res, 204);
    }
    if (req.method === 'GET' && path === '/v1/me/terms') {
      const done = accepted.get(s.email) ?? new Set();
      return send(res, 200, { documents: TERMS.map((t) => ({ ...t, accepted: !u.pending || done.has(`${t.docKind}:${t.version}`), acceptedAt: !u.pending || done.has(`${t.docKind}:${t.version}`) ? '2026-12-02T12:00:00.000Z' : null })) });
    }
    if (req.method === 'POST' && path === '/v1/me/terms-acceptances') {
      const b = await body(req);
      if (!b || !['terms', 'privacy'].includes(b.docKind) || !Number.isInteger(b.version) || b.version < 1) return send(res, 400, apiError('VALIDATION_FAILED', 'Dados inválidos.'));
      if (!TERMS.some((t) => t.docKind === b.docKind && t.version === b.version)) return send(res, 422, apiError('VALIDATION_FAILED', 'Versão não vigente.'));
      const set = accepted.get(s.email) ?? new Set();
      set.add(`${b.docKind}:${b.version}`);
      accepted.set(s.email, set);
      return send(res, 204);
    }
    if (req.method === 'POST' && path === '/v1/me/password') {
      const b = await body(req);
      if (b?.currentPassword !== PASSWORD) return send(res, 422, apiError('PASSWORD_INVALID', 'A senha atual está incorreta.'));
      if (typeof b.newPassword !== 'string' || b.newPassword.length < 10) return send(res, 422, apiError('PASSWORD_WEAK', 'A senha precisa ter de 10 a 128 caracteres.'));
      for (const [t, v] of open) if (t !== token) v.revoked = true;
      return send(res, 204);
    }

    // ---- Equipe (rotas 15 a 22) ----
    const isAdmin = u.roles.admin === true;
    const forbidden = () => send(res, 403, apiError('FORBIDDEN', 'Você não tem permissão para fazer isto.'));
    const invalid = () => send(res, 400, apiError('VALIDATION_FAILED', 'Dados inválidos.'));
    if (req.method === 'GET' && path === '/v1/team') return send(res, 200, { id: team.id, name: team.name, accentHex: team.accentHex, timezone: team.timezone });
    if (path.startsWith('/v1/team/') || (path === '/v1/team' && req.method === 'PATCH')) {
      if (!isAdmin) return forbidden();
    }
    if (req.method === 'PATCH' && path === '/v1/team') {
      const b = await body(req);
      if (!b || typeof b !== 'object' || Array.isArray(b)) return invalid();
      if ('name' in b && (typeof b.name !== 'string' || b.name.length < 1 || b.name.length > 80)) return invalid();
      if ('accentHex' in b && b.accentHex !== null && !(typeof b.accentHex === 'string' && /^#[0-9A-Fa-f]{6}$/.test(b.accentHex))) return invalid();
      if (typeof b.accentHex === 'string' && !contrastOk(b.accentHex.toUpperCase())) return send(res, 422, apiError('THEME_LOW_CONTRAST', 'Esta cor tem pouco contraste. Escolha uma mais clara.'));
      if (typeof b.name === 'string' && b.name.trim().toLowerCase() === 'equipe repetida') return send(res, 409, apiError('CONFLICT', 'Este valor já está em uso.'));
      if (typeof b.name === 'string') team.name = b.name;
      if ('accentHex' in b) team.accentHex = b.accentHex === null ? null : b.accentHex.toUpperCase();
      return send(res, 200, { id: team.id, name: team.name, accentHex: team.accentHex, timezone: team.timezone });
    }
    if (req.method === 'GET' && path === '/v1/team/users') {
      const role = url.searchParams.get('role');
      const status = url.searchParams.get('status');
      if ((role && !['admin', 'coach', 'athlete'].includes(role)) || (status && !['active', 'disabled'].includes(status))) return invalid();
      const list = teamUsers.filter((t) => (!role || t.roles[role]) && (!status || t.status === status));
      return send(res, 200, page(list, url, (t) => t));
    }
    const userRoute = /^\/v1\/team\/users\/([^/]+)$/.exec(path);
    if (req.method === 'PATCH' && userRoute) {
      if (!UUID_RE.test(userRoute[1])) return invalid();
      const b = await body(req);
      if (!b || typeof b !== 'object' || Array.isArray(b)) return invalid();
      const target = teamUsers.find((t) => t.id === userRoute[1]);
      if (!target) return send(res, 404, apiError('NOT_FOUND', 'Não encontramos o que você procura.'));
      const next = { roles: { ...target.roles }, status: target.status };
      if (b.roles) {
        if (target.roles.athlete) return send(res, 422, apiError('ROLE_INVALID', 'Esta combinação de papéis não é permitida.'));
        if (typeof b.roles.admin === 'boolean') next.roles.admin = b.roles.admin;
        if (typeof b.roles.coach === 'boolean') next.roles.coach = b.roles.coach;
        if (!next.roles.admin && !next.roles.coach) return send(res, 422, apiError('ROLE_INVALID', 'Esta combinação de papéis não é permitida.'));
      }
      if (b.status) { if (!['active', 'disabled'].includes(b.status)) return invalid(); next.status = b.status; }
      const admins = teamUsers.filter((t) => (t === target ? next.roles.admin && next.status === 'active' : t.roles.admin && t.status === 'active'));
      if (admins.length === 0) return send(res, 409, apiError('LAST_ADMIN', 'A equipe precisa de pelo menos um administrador ativo.'));
      Object.assign(target, { roles: next.roles, status: next.status });
      if (next.status === 'disabled') for (const v of sessions.values()) if (v.email === target.email) v.revoked = true;
      return send(res, 200, target);
    }
    if (req.method === 'GET' && path === '/v1/team/invites') {
      const state = url.searchParams.get('state');
      if (state && !['open', 'used', 'revoked', 'expired'].includes(state)) return invalid();
      return send(res, 200, page(invites.filter((i) => !state || stateOf(i) === state), url, publicInvite));
    }
    // Rotas com Idempotency-Key: a mesma chave com o mesmo pedido devolve a resposta guardada.
    const resend = /^\/v1\/team\/invites\/([^/]+)\/resend$/.exec(path);
    if (req.method === 'POST' && (path === '/v1/team/invites' || resend)) {
      if (resend && !UUID_RE.test(resend[1])) return invalid();
      const key = req.headers['idempotency-key'];
      if (typeof key !== 'string' || !UUID_RE.test(key)) return send(res, 422, apiError('VALIDATION_FAILED', 'Alguns dados estão inválidos. Confira os campos.'));
      const b = await body(req);
      if (b === null || typeof b !== 'object' || Array.isArray(b)) return invalid();
      idemLog.push({ method: req.method, path, key });
      const hash = createHash('sha256').update(`${req.method} ${path} ${JSON.stringify(b)}`).digest('hex');
      const prior = idem.get(key);
      if (prior) {
        if (prior.hash !== hash) return send(res, 422, apiError('IDEMPOTENCY_KEY_REUSED', 'Esta chave já foi usada com outro pedido.'));
        return send(res, prior.status, prior.body);
      }
      const finish = (status, out, store) => {
        if (store) idem.set(key, { hash, status, body: out });
        if (dropNext && store) { dropNext = false; return req.socket.destroy(); } // a resposta se perde, o convite fica gravado
        return send(res, status, out);
      };
      if (resend) {
        const old = invites.find((i) => i.id === resend[1]);
        if (!old) return send(res, 404, apiError('NOT_FOUND', 'Não encontramos o que você procura.'));
        if (old.usedAt) return send(res, 409, apiError('CONFLICT', 'Este valor já está em uso.'));
        if (!old.revokedAt) old.revokedAt = new Date().toISOString();
        return finish(200, publicInvite(newInvite(old.email, old.roles, old.coachId)), true);
      }
      const r = b.roles;
      const emailOk = typeof b.email === 'string' && b.email.length >= 1 && b.email.length <= 254;
      const rolesOk = r && ['admin', 'coach', 'athlete'].every((k) => typeof r[k] === 'boolean');
      if (!emailOk || !rolesOk || (b.coachId !== undefined && !UUID_RE.test(String(b.coachId)))) return invalid();
      const roleInvalid = !(r.admin || r.coach || r.athlete) || (r.athlete && (r.admin || r.coach))
        || (b.coachId !== undefined && !(r.athlete && teamUsers.some((t) => t.id === b.coachId && t.roles.coach && t.status === 'active')));
      if (roleInvalid) return send(res, 422, apiError('ROLE_INVALID', 'Esta combinação de papéis não é permitida.'));
      const email = b.email.trim().toLowerCase();
      if (emailKnown(email)) return send(res, 409, apiError('EMAIL_IN_USE', 'Não foi possível usar este e-mail.'));
      if (invites.some((i) => i.email === email && stateOf(i) === 'open')) return send(res, 409, apiError('CONFLICT', 'Já existe um convite aberto; use reenviar.'));
      return finish(201, publicInvite(newInvite(email, { admin: r.admin, coach: r.coach, athlete: r.athlete }, b.coachId)), true);
    }
    const revoke = /^\/v1\/team\/invites\/([^/]+)$/.exec(path);
    if (req.method === 'DELETE' && revoke) {
      if (!UUID_RE.test(revoke[1])) return invalid();
      const i = invites.find((x) => x.id === revoke[1]);
      if (!i) return send(res, 404, apiError('NOT_FOUND', 'Não encontramos o que você procura.'));
      if (i.usedAt) return send(res, 409, apiError('CONFLICT', 'Este valor já está em uso.'));
      if (!i.revokedAt) i.revokedAt = new Date().toISOString();
      return send(res, 204);
    }

    // ---- Alunos e auditoria (rotas 23, 25, 27 e 28) ----
    const UUID_I = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    const limitOf = () => { const v = url.searchParams.get('limit'); if (v === null) return 50; const n = Number(v); return Number.isInteger(n) && n >= 1 && n <= 100 ? n : null; };
    const cursorOf = () => { const c = url.searchParams.get('cursor'); if (c === null) return { ok: true, at: null }; const d = c.length <= 200 ? unb64(c) : null; return d && typeof d.a === 'string' && typeof d.id === 'string' ? { ok: true, at: d } : { ok: false }; };
    const lowerName = (a) => a.name.toLowerCase();
    const publicAthlete = (a) => ({ id: a.id, name: a.name, email: a.email, status: a.status, coach: coachRef(a) });
    if (req.method === 'GET' && path === '/v1/athletes') {
      if (!(u.roles.admin || u.roles.coach)) return forbidden();
      const status = url.searchParams.get('status') ?? 'active';
      const q = url.searchParams.get('q');
      const limit = limitOf();
      const cur = cursorOf();
      if (!['active', 'disabled'].includes(status) || (q !== null && (q.length < 1 || q.length > 100)) || limit === null || !cur.ok) return invalid();
      const rows = athletes
        .filter((a) => a.status === status && (u.roles.admin || links.get(a.id)?.coachId === u.id) && (q === null || a.name.toLowerCase().includes(q.toLowerCase())))
        .sort((x, y) => (lowerName(x) < lowerName(y) ? -1 : lowerName(x) > lowerName(y) ? 1 : x.id < y.id ? -1 : 1))
        .filter((a) => !cur.at || lowerName(a) > cur.at.a || (lowerName(a) === cur.at.a && a.id > cur.at.id));
      const items = rows.slice(0, limit);
      return send(res, 200, { items: items.map(publicAthlete), nextCursor: rows.length > limit ? b64({ a: lowerName(items[items.length - 1]), id: items[items.length - 1].id }) : null });
    }
    const athleteOne = /^\/v1\/athletes\/([^/]+)$/.exec(path);
    if (req.method === 'GET' && athleteOne) {
      const a = UUID_I.test(athleteOne[1]) ? athletes.find((x) => x.id === athleteOne[1]) : undefined;
      if (!a) return send(res, 404, apiError('NOT_FOUND', 'Não encontramos o que você procura.'));
      if (!(u.roles.admin || (u.roles.coach && links.get(a.id)?.coachId === u.id))) return forbidden();
      return send(res, 200, { ...publicAthlete(a), consents: health.consentList(a.id) });
    }
    const coachRoute = /^\/v1\/team\/athletes\/([^/]+)\/coach$/.exec(path);
    if (req.method === 'PUT' && coachRoute) {
      if (!UUID_I.test(coachRoute[1])) return invalid();
      const b = await body(req);
      if (!b || typeof b.coachId !== 'string' || !UUID_I.test(b.coachId)) return invalid();
      const a = athletes.find((x) => x.id === coachRoute[1]);
      if (!a) return send(res, 404, apiError('NOT_FOUND', 'Não encontramos o que você procura.'));
      if (conflictNext) { conflictNext = false; return send(res, 409, apiError('CONFLICT', 'Outra troca aconteceu ao mesmo tempo. Tente de novo.')); }
      if (!teamUsers.some((t) => t.id === b.coachId && t.roles.coach && t.status === 'active')) return send(res, 422, apiError('ROLE_INVALID', 'Esta combinação de papéis não é permitida.'));
      const old = links.get(a.id);
      if (old && old.coachId === b.coachId) return send(res, 200, old);
      const now = new Date().toISOString();
      const link = { id: randomUUID(), athleteId: a.id, coachId: b.coachId, startedAt: now, endedAt: null };
      links.set(a.id, link);
      a.coachId = b.coachId;
      audit.push({ id: randomUUID(), occurredAt: now, action: 'link.change', actorUserId: u.id, objectType: 'athlete_link', objectId: link.id, subjectUserId: a.id, meta: { fromCoachId: old?.coachId ?? null, toCoachId: b.coachId } });
      return send(res, 200, link);
    }
    if (req.method === 'GET' && path === '/v1/team/audit') {
      const g = (k) => url.searchParams.get(k);
      const limit = limitOf();
      const cur = cursorOf();
      const when = (k) => { const v = g(k); if (v === null) return { ok: true, ms: null }; const ms = /^\d{4}-\d{2}-\d{2}T[\d:.]+(Z|[+-]\d{2}:\d{2})$/.test(v) ? Date.parse(v) : NaN; return Number.isNaN(ms) ? { ok: false } : { ok: true, ms }; };
      const from = when('from');
      const to = when('to');
      if ((g('action') !== null && !ACTIONS.includes(g('action'))) || (g('actorId') !== null && !UUID_I.test(g('actorId'))) || (g('subjectId') !== null && !UUID_I.test(g('subjectId')))
        || !from.ok || !to.ok || limit === null || !cur.ok) return invalid();
      if (from.ms !== null && to.ms !== null && (from.ms > to.ms || to.ms - from.ms > 366 * 86_400_000)) return send(res, 422, apiError('VALIDATION_FAILED', 'Alguns dados estão inválidos. Confira os campos.'));
      const rows = audit
        .filter((r) => (g('action') === null || r.action === g('action')) && (g('actorId') === null || r.actorUserId === g('actorId')) && (g('subjectId') === null || r.subjectUserId === g('subjectId'))
          && (from.ms === null || Date.parse(r.occurredAt) >= from.ms) && (to.ms === null || Date.parse(r.occurredAt) < to.ms))
        .sort((x, y) => (x.occurredAt === y.occurredAt ? (x.id < y.id ? 1 : -1) : x.occurredAt < y.occurredAt ? 1 : -1))
        .filter((r) => !cur.at || r.occurredAt < cur.at.a || (r.occurredAt === cur.at.a && r.id < cur.at.id));
      const items = rows.slice(0, limit);
      const last = items[items.length - 1];
      return send(res, 200, {
        items: items.map((r) => ({ ...r, actorName: nameOf(r.actorUserId), subjectName: nameOf(r.subjectUserId) })),
        nextCursor: rows.length > limit ? b64({ a: last.occurredAt, id: last.id }) : null,
      });
    }
    if (await health.handle(req, res, path, url, u)) return; // /v1/features, ficha, marcas e lesões
    if (await weekReview.handle(req, res, path, url, u)) return; // week-review: rotas 50 a 54 das semanas da faixa `e`; as outras seguem para `weeks`
    { // catalog: rotas 40 a 46
      const c = await catalog.handle(req, url, path, u, () => body(req));
      if (c) return send(res, c.status, c.body);
    }
    { // weeks: rotas 47 a 58 (a 202 leva corpo, então não passa por `send`)
      const w = await weeks.handle(req, url, path, u, () => body(req));
      if (w?.drop) return req.socket.destroy();
      if (w) { if (w.status === 204) return send(res, 204); res.writeHead(w.status, { 'content-type': 'application/json' }); return res.end(JSON.stringify(w.body)); }
    }
    if (s4.handle(req, res, path, url, u)) return; // s4: rotas 59, 60 e 65 a 68
    { // wods: rotas 69 a 82
      const c = await wods.handle(req, url, path, u, () => body(req));
      if (c?.status === 202) { // rota 82: o 202 do PDF do WOD tem corpo, ao contrário dos 202 sem corpo de `send`
        res.writeHead(202, { 'content-type': 'application/json' });
        return res.end(JSON.stringify(c.body));
      }
      if (c?.file) { // rota 81: o arquivo do PDF do WOD
        res.writeHead(200, { 'content-type': 'application/pdf', 'content-disposition': `attachment; filename="${c.file.fileName}"`, 'cache-control': 'private, no-store' });
        return res.end(c.file.bytes);
      }
      if (c) return c.drop ? req.socket.destroy() : send(res, c.status, c.body);
    }
    if (meals.handle(req, res, path, url, u)) return; // meals (HIST-ET-023): rotas 85 e 89
    if (album.handle(req, res, path, url, u)) return; // album (HIST-ET-026): rota 93
    if (measurements.handle(req, res, path, url, u)) return; // measurements (HIST-ET-025): rota 92
    if (closing.handle(req, res, path, url, u)) return; // closing (HIST-ET-028): rotas 24 e 26
    return send(res, 404, apiError('NOT_FOUND', 'Rota inexistente.'));
  });
  return server;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const PORT = Number(process.env.MOCK_API_PORT ?? 4317);
  createMockApi().listen(PORT, '127.0.0.1', () => console.log(`mock-api em http://127.0.0.1:${PORT}`));
}
