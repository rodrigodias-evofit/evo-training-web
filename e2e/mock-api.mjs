// Servidor falso da API para os testes (porta 4317). Só para teste.
// Responde no formato do contrato (contract/openapi.json); src/test/mock-api.spec.ts confere isso.
import { randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';

const TENANT = '0190a000-0000-7000-8000-000000000001';
const PASSWORD = 'senha-de-teste-10';
const TERMS = [
  { docKind: 'terms', version: 1, bodyPt: 'Termos de uso de exemplo, versão 1.', publishedAt: '2026-12-01T12:00:00.000Z' },
  { docKind: 'privacy', version: 1, bodyPt: 'Aviso de privacidade de exemplo, versão 1.', publishedAt: '2026-12-01T12:00:00.000Z' },
];
const USERS = {
  'aluno@exemplo.test': { id: '0190a000-0000-7000-8000-0000000000a1', name: 'Aluno Exemplo', roles: { admin: false, coach: true, athlete: false }, pending: false, others: 2 },
  'termos@exemplo.test': { id: '0190a000-0000-7000-8000-0000000000a2', name: 'Pessoa Exemplo', roles: { admin: false, coach: true, athlete: false }, pending: true, others: 0 },
  'solo@exemplo.test': { id: '0190a000-0000-7000-8000-0000000000a3', name: 'Treinador Exemplo', roles: { admin: true, coach: false, athlete: false }, pending: false, others: 0 },
  'bloqueado@exemplo.test': null,
};

export function createMockApi() {
  let sessions; // token -> { id, email, client, label, lastUsedAt, revoked }
  let accepted; // email -> Set('kind:version')
  let outage;
  const reset = () => { sessions = new Map(); accepted = new Map(); outage = false; };
  reset();

  const apiError = (code, message, retryAfterSec = null) => ({ error: { code, message, details: [], requestId: 'req-mock', retryAfterSec } });
  const send = (res, status, body, headers = {}) => {
    if (status === 204) { res.writeHead(204, headers); return res.end(); }
    res.writeHead(status, { 'content-type': 'application/json', ...headers });
    res.end(JSON.stringify(body));
  };
  const addSession = (email, client, label) => {
    const token = `${TENANT}.token-falso-de-teste-${randomUUID().replaceAll('-', '')}`;
    sessions.set(token, { id: randomUUID(), email, client, label, lastUsedAt: new Date().toISOString(), revoked: false });
    return token;
  };
  const pendingOf = (email) => {
    if (!USERS[email]?.pending) return [];
    const done = accepted.get(email) ?? new Set();
    return TERMS.filter((t) => !done.has(`${t.docKind}:${t.version}`));
  };
  const body = (req) => new Promise((resolve) => {
    let raw = '';
    req.on('data', (c) => { raw += c; });
    req.on('end', () => { try { resolve(raw ? JSON.parse(raw) : {}); } catch { resolve(null); } });
  });

  const server = createServer(async (req, res) => {
    const url = new URL(req.url ?? '/', 'http://x');
    const path = url.pathname;
    if (req.method === 'GET' && path === '/healthz') return send(res, 200, { ok: true });

    // Controle do teste (não existe no contrato).
    if (req.method === 'POST' && path === '/__test/reset') { reset(); return send(res, 200, { ok: true }); }
    if (req.method === 'POST' && path === '/__test/revoke') { for (const s of sessions.values()) s.revoked = true; return send(res, 200, { ok: true }); }
    if (req.method === 'POST' && path === '/__test/outage') { outage = (await body(req))?.on === true; return send(res, 200, { ok: true }); }

    if (req.method === 'POST' && path === '/v1/auth/login') {
      const b = await body(req);
      const email = typeof b?.email === 'string' ? b.email.trim().toLowerCase() : '';
      if (email === 'bloqueado@exemplo.test') {
        return send(res, 401, apiError('AUTH_INVALID_CREDENTIALS', 'E-mail ou senha incorretos.', 899), { 'retry-after': '899' });
      }
      const u = USERS[email];
      if (!u || b.password !== PASSWORD || !['web', 'mobile'].includes(b.client)) {
        if (b === null || typeof b.email !== 'string' || typeof b.password !== 'string' || !['web', 'mobile'].includes(b.client)) {
          return send(res, 400, apiError('VALIDATION_FAILED', 'Dados inválidos.'));
        }
        return send(res, 401, apiError('AUTH_INVALID_CREDENTIALS', 'E-mail ou senha incorretos.'));
      }
      const token = addSession(email, 'web', 'Navegador de teste');
      for (let i = 0; i < u.others; i += 1) addSession(email, i % 2 === 0 ? 'mobile' : 'web', i % 2 === 0 ? 'Celular Exemplo' : 'Notebook Exemplo');
      return send(res, 200, { token, user: { id: u.id, name: u.name, email, roles: u.roles }, team: { name: 'Equipe Exemplo', accentHex: null } });
    }
    if (path === '/healthz' || !path.startsWith('/v1/')) return send(res, 404, apiError('NOT_FOUND', 'Rota inexistente.'));

    // Daqui em diante a rota exige sessão aberta.
    const token = /^Bearer (.+)$/.exec(req.headers.authorization ?? '')?.[1];
    const s = token ? sessions.get(token) : undefined;
    if (!s) return send(res, 401, apiError('AUTH_REQUIRED', 'Entre na sua conta para continuar.'));
    if (s.revoked) return send(res, 401, apiError('AUTH_SESSION_REVOKED', 'Sua sessão foi encerrada.'));
    if (outage) return send(res, 500, apiError('INTERNAL', 'Erro interno.'));
    const u = USERS[s.email];
    s.lastUsedAt = new Date().toISOString();
    const open = [...sessions.entries()].filter(([, v]) => v.email === s.email && !v.revoked);

    if (req.method === 'POST' && path === '/v1/auth/logout') { s.revoked = true; return send(res, 204); }
    if (req.method === 'GET' && path === '/v1/me') {
      return send(res, 200, {
        user: { id: u.id, name: u.name, email: s.email, roles: u.roles }, roles: u.roles,
        team: { name: 'Equipe Exemplo', accentHex: null },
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
    return send(res, 404, apiError('NOT_FOUND', 'Rota inexistente.'));
  });
  return server;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const PORT = Number(process.env.MOCK_API_PORT ?? 4317);
  createMockApi().listen(PORT, '127.0.0.1', () => console.log(`mock-api em http://127.0.0.1:${PORT}`));
}
