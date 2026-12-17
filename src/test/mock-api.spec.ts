import { readFileSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { http, passthrough } from 'msw';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { server as msw } from './msw';
import { createMockApi } from '../../e2e/mock-api.mjs';

/* Confere que o servidor falso do e2e responde no formato exato do contrato (esquemas de contract/openapi.json). */
type Schema = { $ref?: string; type?: string | string[]; required?: string[]; properties?: Record<string, Schema>; items?: Schema; enum?: unknown[]; format?: string; minLength?: number };
const spec = JSON.parse(readFileSync('contract/openapi.json', 'utf8')) as {
  paths: Record<string, Record<string, { responses: Record<string, { content?: { 'application/json': { schema: Schema } } }> }>>;
  components: { schemas: Record<string, Schema> };
};
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

function violations(schema: Schema, value: unknown, at = '$'): string[] {
  if (schema.$ref) return violations(spec.components.schemas[schema.$ref.split('/').pop()!]!, value, at);
  const types = ([] as string[]).concat(schema.type ?? []);
  const kind = value === null ? 'null' : Array.isArray(value) ? 'array' : Number.isInteger(value) ? 'integer' : typeof value;
  if (types.length && !types.includes(kind) && !(kind === 'integer' && types.includes('number'))) return [`${at}: tipo ${kind}, esperado ${types.join('|')}`];
  const out: string[] = [];
  if (schema.enum && !schema.enum.includes(value)) out.push(`${at}: fora do enum`);
  if (value !== null && schema.format === 'uuid' && !UUID.test(String(value))) out.push(`${at}: uuid inválido`);
  if (value !== null && schema.format === 'date-time' && Number.isNaN(Date.parse(String(value)))) out.push(`${at}: data inválida`);
  if (kind === 'object') {
    const obj = value as Record<string, unknown>;
    for (const k of schema.required ?? []) if (!(k in obj)) out.push(`${at}.${k}: faltando`);
    for (const k of Object.keys(obj)) {
      if (schema.properties && !(k in schema.properties)) out.push(`${at}.${k}: campo fora do contrato`);
      else if (schema.properties) out.push(...violations(schema.properties[k]!, obj[k], `${at}.${k}`));
    }
  }
  if (kind === 'array' && schema.items) (value as unknown[]).forEach((v, i) => out.push(...violations(schema.items!, v, `${at}[${i}]`)));
  return out;
}

const server = createMockApi();
let base = '';
beforeAll(async () => {
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r)); base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`; });
beforeEach(() => { msw.use(http.all(/^http:\/\/127\.0\.0\.1:\d+\//, () => passthrough())); }); // fala com o servidor falso de verdade
afterAll(() => new Promise<void>((r) => server.close(() => r())));

async function call(method: string, path: string, token?: string, json?: unknown, extra: Record<string, string> = {}) {
  const res = await fetch(base + path, {
    method,
    headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), ...(json ? { 'content-type': 'application/json' } : {}), ...extra },
    body: json ? JSON.stringify(json) : undefined,
  });
  const text = await res.text();
  return { status: res.status, headers: res.headers, body: text ? JSON.parse(text) : undefined };
}
function expectContract(method: string, route: string, r: { status: number; body: unknown }) {
  const resp = spec.paths[route]![method.toLowerCase()]!.responses[String(r.status)];
  expect(resp, `${method} ${route} respondeu ${r.status}, que o contrato não lista`).toBeDefined();
  const schema = resp!.content?.['application/json']?.schema;
  if (schema) expect(violations(schema, r.body)).toEqual([]);
  else expect(r.body).toBeUndefined();
}

describe('servidor falso do e2e segue o contrato', () => {
  it('login, me, aparelhos, termos, senha e saída', async () => {
    await call('POST', '/__test/reset');
    const ok = await call('POST', '/v1/auth/login', undefined, { email: 'aluno@exemplo.test', password: 'senha-de-teste-10', client: 'web' });
    expectContract('POST', '/v1/auth/login', ok);
    const token = ok.body.token as string;
    expect(token).toMatch(/^[0-9a-f-]{36}\./);
    for (const [m, route, path] of [['GET', '/v1/me', '/v1/me'], ['GET', '/v1/me/sessions', '/v1/me/sessions'], ['GET', '/v1/me/terms', '/v1/me/terms']] as const) {
      const r = await call(m, path, token);
      expect(r.status).toBe(200);
      expectContract(m, route, r);
    }
    const list = (await call('GET', '/v1/me/sessions', token)).body as { id: string; current: boolean }[];
    expect(list.filter((s) => s.current)).toHaveLength(1);
    const other = list.find((s) => !s.current)!;
    expectContract('DELETE', '/v1/me/sessions/{sessionId}', await call('DELETE', `/v1/me/sessions/${other.id}`, token));
    expectContract('DELETE', '/v1/me/sessions/{sessionId}', await call('DELETE', `/v1/me/sessions/${other.id}`, token)); // 404
    expectContract('DELETE', '/v1/me/sessions/{sessionId}', await call('DELETE', '/v1/me/sessions/x', token)); // 400
    expectContract('DELETE', '/v1/me/sessions', await call('DELETE', '/v1/me/sessions', token));
    expectContract('POST', '/v1/me/terms-acceptances', await call('POST', '/v1/me/terms-acceptances', token, { docKind: 'terms', version: 1 }));
    expectContract('POST', '/v1/me/terms-acceptances', await call('POST', '/v1/me/terms-acceptances', token, { docKind: 'terms', version: 99 }));
    expectContract('POST', '/v1/me/password', await call('POST', '/v1/me/password', token, { currentPassword: 'errada', newPassword: 'x' }));
    expectContract('POST', '/v1/me/password', await call('POST', '/v1/me/password', token, { currentPassword: 'senha-de-teste-10', newPassword: 'outra-senha-10' }));
    expectContract('POST', '/v1/auth/logout', await call('POST', '/v1/auth/logout', token));
    const after = await call('GET', '/v1/me', token);
    expect(after.body.error.code).toBe('AUTH_SESSION_REVOKED');
    expectContract('GET', '/v1/me', after);
  });
  it('erros de login: senha errada, bloqueio com Retry-After e corpo inválido', async () => {
    const wrong = await call('POST', '/v1/auth/login', undefined, { email: 'aluno@exemplo.test', password: 'errada', client: 'web' });
    expectContract('POST', '/v1/auth/login', wrong);
    const locked = await call('POST', '/v1/auth/login', undefined, { email: 'bloqueado@exemplo.test', password: 'senha-de-teste-10', client: 'web' });
    expect(locked.status).toBe(401);
    expect(locked.headers.get('retry-after')).toBe('899');
    expect(locked.body.error.retryAfterSec).toBe(899);
    expectContract('POST', '/v1/auth/login', locked);
    expectContract('POST', '/v1/auth/login', await call('POST', '/v1/auth/login', undefined, { email: 1 }));
    expectContract('GET', '/v1/me', await call('GET', '/v1/me'));
  });
  it('usuário com termo pendente vê os dois documentos em termsPending', async () => {
    await call('POST', '/__test/reset');
    const l = await call('POST', '/v1/auth/login', undefined, { email: 'termos@exemplo.test', password: 'senha-de-teste-10', client: 'web' });
    const me = await call('GET', '/v1/me', l.body.token);
    expect(me.body.termsPending).toHaveLength(2);
    expectContract('GET', '/v1/me', me);
  });
});

const PASS = 'senha-de-teste-10';
const UUID_K = () => crypto.randomUUID();
const login = async (email: string) => (await call('POST', '/v1/auth/login', undefined, { email, password: PASS, client: 'web' })).body.token as string;

describe('servidor falso: redefinição de senha e convite (rotas 3 a 6)', () => {
  it('redefinição: 202 sem corpo com e sem cadastro; confirmação 204, 410 e 422', async () => {
    await call('POST', '/__test/reset');
    for (const email of ['aluno@exemplo.test', 'ninguem@exemplo.test']) {
      const r = await call('POST', '/v1/auth/password-reset/request', undefined, { email });
      expect(r.status).toBe(202);
      expectContract('POST', '/v1/auth/password-reset/request', r);
    }
    expectContract('POST', '/v1/auth/password-reset/request', await call('POST', '/v1/auth/password-reset/request', undefined, { email: 1 }));
    const { body: { token } } = await call('POST', '/__test/mint-reset');
    expectContract('POST', '/v1/auth/password-reset/confirm', await call('POST', '/v1/auth/password-reset/confirm', undefined, { token: 'x', newPassword: 'outra-senha-10' }));
    expectContract('POST', '/v1/auth/password-reset/confirm', await call('POST', '/v1/auth/password-reset/confirm', undefined, { token, newPassword: 'curta' }));
    expectContract('POST', '/v1/auth/password-reset/confirm', await call('POST', '/v1/auth/password-reset/confirm', undefined, { token }));
    const ok = await call('POST', '/v1/auth/password-reset/confirm', undefined, { token, newPassword: 'outra-senha-10' });
    expect(ok.status).toBe(204);
    expectContract('POST', '/v1/auth/password-reset/confirm', ok);
    expect((await call('POST', '/v1/auth/password-reset/confirm', undefined, { token, newPassword: 'outra-senha-10' })).status).toBe(410); // uso único
  });
  it('convite: inspect, accept com erros e sucesso', async () => {
    await call('POST', '/__test/reset');
    const { body: mint } = await call('POST', '/__test/mint-invite', undefined, { email: 'novo@exemplo.test', roles: { admin: false, coach: true, athlete: false } });
    const info = await call('POST', '/v1/auth/invites/inspect', undefined, { token: mint.token });
    expect(info.body.emailMasked).toBe('n***@exemplo.test');
    expectContract('POST', '/v1/auth/invites/inspect', info);
    expectContract('POST', '/v1/auth/invites/inspect', await call('POST', '/v1/auth/invites/inspect', undefined, { token: 'x' }));
    expectContract('POST', '/v1/auth/invites/inspect', await call('POST', '/v1/auth/invites/inspect', undefined, {}));
    const base = { token: mint.token, name: 'Pessoa Exemplo', password: PASS, acceptedDocs: info.body.documents.map((d: { docKind: string; version: number }) => ({ docKind: d.docKind, version: d.version })), client: 'web' };
    expectContract('POST', '/v1/auth/invites/accept', await call('POST', '/v1/auth/invites/accept', undefined, { ...base, password: 'curta' }));
    expectContract('POST', '/v1/auth/invites/accept', await call('POST', '/v1/auth/invites/accept', undefined, { ...base, acceptedDocs: [] }));
    expectContract('POST', '/v1/auth/invites/accept', await call('POST', '/v1/auth/invites/accept', undefined, { token: 1 }));
    expectContract('POST', '/v1/auth/invites/accept', await call('POST', '/v1/auth/invites/accept', undefined, { ...base, token: 'x' }));
    const { body: used } = await call('POST', '/__test/mint-invite', undefined, { email: 'aluno@exemplo.test' });
    expectContract('POST', '/v1/auth/invites/accept', await call('POST', '/v1/auth/invites/accept', undefined, { ...base, token: used.token })); // 409
    const ok = await call('POST', '/v1/auth/invites/accept', undefined, { ...base, deviceLabel: 'Chrome no Mac' });
    expect(ok.status).toBe(201);
    expectContract('POST', '/v1/auth/invites/accept', ok);
    expectContract('POST', '/v1/auth/invites/accept', await call('POST', '/v1/auth/invites/accept', undefined, base)); // 410, uso único
    const { body: kid } = await call('POST', '/__test/mint-invite', undefined, { email: 'jovem@exemplo.test', roles: { admin: false, coach: false, athlete: true } });
    const young = await call('POST', '/v1/auth/invites/accept', undefined, { ...base, token: kid.token, birthDate: '2015-01-01' });
    expect(young.body.error.code).toBe('AGE_UNDER_18');
    expectContract('POST', '/v1/auth/invites/accept', young);
    expectContract('POST', '/v1/auth/invites/accept', await call('POST', '/v1/auth/invites/accept', undefined, { ...base, token: kid.token })); // sem birthDate: 422
  });
});

describe('servidor falso: equipe, usuários e convites do administrador (rotas 15 a 22)', () => {
  it('equipe: leitura, tema, contraste, nome repetido, permissão', async () => {
    await call('POST', '/__test/reset');
    const admin = await login('admin@exemplo.test');
    const coach = await login('aluno@exemplo.test');
    expectContract('GET', '/v1/team', await call('GET', '/v1/team', coach));
    expectContract('GET', '/v1/team', await call('GET', '/v1/team'));
    const saved = await call('PATCH', '/v1/team', admin, { accentHex: '#1f6feb' });
    expect(saved.body.accentHex).toBe('#1F6FEB');
    expectContract('PATCH', '/v1/team', saved);
    expectContract('PATCH', '/v1/team', await call('PATCH', '/v1/team', admin, { accentHex: '#000000' }));
    expectContract('PATCH', '/v1/team', await call('PATCH', '/v1/team', admin, { name: 'Equipe Repetida' }));
    expectContract('PATCH', '/v1/team', await call('PATCH', '/v1/team', admin, { accentHex: 'azul' }));
    expectContract('PATCH', '/v1/team', await call('PATCH', '/v1/team', coach, { name: 'X' }));
    expectContract('PATCH', '/v1/team', await call('PATCH', '/v1/team', admin, { accentHex: null }));
  });
  it('usuários: lista, filtros, página, papéis, último administrador', async () => {
    await call('POST', '/__test/reset');
    const admin = await login('admin@exemplo.test');
    const list = await call('GET', '/v1/team/users?limit=2', admin);
    expect(list.body.items).toHaveLength(2);
    expect(list.body.nextCursor).not.toBeNull();
    expectContract('GET', '/v1/team/users', list);
    expectContract('GET', '/v1/team/users', await call('GET', `/v1/team/users?limit=2&cursor=${list.body.nextCursor}`, admin));
    expectContract('GET', '/v1/team/users', await call('GET', '/v1/team/users?role=coach&status=active', admin));
    expectContract('GET', '/v1/team/users', await call('GET', '/v1/team/users?role=chefe', admin));
    expectContract('GET', '/v1/team/users', await call('GET', '/v1/team/users', await login('aluno@exemplo.test')));
    const all = (await call('GET', '/v1/team/users', admin)).body.items as { id: string; email: string }[];
    const id = (email: string) => all.find((u) => u.email === email)!.id;
    const ok = await call('PATCH', `/v1/team/users/${id('treinador@exemplo.test')}`, admin, { roles: { admin: true } });
    expect(ok.body.roles.admin).toBe(true);
    expectContract('PATCH', '/v1/team/users/{userId}', ok);
    expectContract('PATCH', '/v1/team/users/{userId}', await call('PATCH', `/v1/team/users/${id('aluno1@exemplo.test')}`, admin, { roles: { coach: true } })); // 422
    expectContract('PATCH', '/v1/team/users/{userId}', await call('PATCH', `/v1/team/users/${id('treinador@exemplo.test')}`, admin, { roles: { admin: false, coach: false } })); // 422
    expectContract('PATCH', '/v1/team/users/{userId}', await call('PATCH', `/v1/team/users/${UUID_K()}`, admin, { status: 'disabled' })); // 404
    expectContract('PATCH', '/v1/team/users/{userId}', await call('PATCH', '/v1/team/users/x', admin, {})); // 400
    expectContract('PATCH', '/v1/team/users/{userId}', await call('PATCH', `/v1/team/users/${id('treinador@exemplo.test')}`, admin, { status: 'disabled' }));
    const last = await call('PATCH', `/v1/team/users/${id('admin@exemplo.test')}`, admin, { roles: { admin: false } });
    expectContract('PATCH', '/v1/team/users/{userId}', last);
    const lastOff = await call('PATCH', `/v1/team/users/${id('admin@exemplo.test')}`, admin, { status: 'disabled' });
    expect(lastOff.body.error.code).toBe('LAST_ADMIN');
    expectContract('PATCH', '/v1/team/users/{userId}', lastOff);
  });
  it('convites: criar com chave, repetir, reutilizar, reenviar, revogar e listar sem código', async () => {
    await call('POST', '/__test/reset');
    const admin = await login('admin@exemplo.test');
    const key = UUID_K();
    const body = { email: 'Nova@Exemplo.test', roles: { admin: false, coach: true, athlete: false } };
    const hdr = { 'idempotency-key': key };
    const created = await call('POST', '/v1/team/invites', admin, body, hdr);
    expect(created.status).toBe(201);
    expectContract('POST', '/v1/team/invites', created);
    expect(JSON.stringify(created.body)).not.toContain('token');
    const again = await call('POST', '/v1/team/invites', admin, body, hdr);
    expect(again.body).toEqual(created.body); // mesma chave e mesmo corpo: resposta guardada
    expect((await call('GET', '/__test/invite-count')).body.count).toBe(1);
    expectContract('POST', '/v1/team/invites', await call('POST', '/v1/team/invites', admin, { ...body, email: 'outra@exemplo.test' }, hdr)); // 422 chave reutilizada
    expectContract('POST', '/v1/team/invites', await call('POST', '/v1/team/invites', admin, body)); // 422 sem chave
    expectContract('POST', '/v1/team/invites', await call('POST', '/v1/team/invites', admin, body, { 'idempotency-key': UUID_K() })); // 409 aberto
    expectContract('POST', '/v1/team/invites', await call('POST', '/v1/team/invites', admin, { ...body, email: 'aluno@exemplo.test' }, { 'idempotency-key': UUID_K() })); // 409 e-mail
    expectContract('POST', '/v1/team/invites', await call('POST', '/v1/team/invites', admin, { email: 'x@exemplo.test', roles: { admin: true, coach: false, athlete: true } }, { 'idempotency-key': UUID_K() })); // 422
    expectContract('POST', '/v1/team/invites', await call('POST', '/v1/team/invites', admin, { email: 1 }, { 'idempotency-key': UUID_K() })); // 400
    expectContract('POST', '/v1/team/invites', await call('POST', '/v1/team/invites', await login('aluno@exemplo.test'), body, { 'idempotency-key': UUID_K() })); // 403
    const list = await call('GET', '/v1/team/invites?state=open', admin);
    expectContract('GET', '/v1/team/invites', list);
    expectContract('GET', '/v1/team/invites', await call('GET', '/v1/team/invites?state=nada', admin));
    const id = created.body.id as string;
    const resent = await call('POST', `/v1/team/invites/${id}/resend`, admin, undefined, { 'idempotency-key': UUID_K() });
    expectContract('POST', '/v1/team/invites/{inviteId}/resend', resent);
    expectContract('POST', '/v1/team/invites/{inviteId}/resend', await call('POST', `/v1/team/invites/${UUID_K()}/resend`, admin, undefined, { 'idempotency-key': UUID_K() })); // 404
    expectContract('POST', '/v1/team/invites/{inviteId}/resend', await call('POST', '/v1/team/invites/x/resend', admin, undefined, { 'idempotency-key': UUID_K() })); // 400
    expectContract('DELETE', '/v1/team/invites/{inviteId}', await call('DELETE', `/v1/team/invites/${resent.body.id}`, admin));
    expectContract('DELETE', '/v1/team/invites/{inviteId}', await call('DELETE', `/v1/team/invites/${UUID_K()}`, admin)); // 404
    expectContract('DELETE', '/v1/team/invites/{inviteId}', await call('DELETE', '/v1/team/invites/x', admin)); // 400
    const { body: m } = await call('POST', '/__test/mint-invite', undefined, { email: 'usado@exemplo.test' });
    const docs = (await call('POST', '/v1/auth/invites/inspect', undefined, { token: m.token })).body.documents;
    await call('POST', '/v1/auth/invites/accept', undefined, { token: m.token, name: 'Pessoa', password: PASS, acceptedDocs: docs, client: 'web' });
    expectContract('DELETE', '/v1/team/invites/{inviteId}', await call('DELETE', `/v1/team/invites/${m.id}`, admin)); // 409
    expectContract('POST', '/v1/team/invites/{inviteId}/resend', await call('POST', `/v1/team/invites/${m.id}/resend`, admin, undefined, { 'idempotency-key': UUID_K() })); // 409
  });
});

describe('servidor falso: alunos, troca de treinador e auditoria (rotas 23, 25, 27 e 28)', () => {
  const D1 = '0190a000-0000-7000-8000-0000000000d1';
  const D4 = '0190a000-0000-7000-8000-0000000000d4';
  const C2 = '0190a000-0000-7000-8000-0000000000c2';
  it('lista de alunos: administrador vê todos, treinador só os seus, aluno e anônimo recebem erro', async () => {
    await call('POST', '/__test/reset');
    const admin = await login('admin@exemplo.test');
    const coach = await login('aluno@exemplo.test');
    const all = await call('GET', '/v1/athletes', admin);
    expect(all.body.items.map((a: { name: string }) => a.name)).toEqual(['Aluno Um Exemplo', 'Bruna Exemplo', 'Carlos Exemplo', 'Diana Exemplo']);
    expectContract('GET', '/v1/athletes', all);
    const mine = await call('GET', '/v1/athletes', coach);
    expect(mine.body.items.map((a: { name: string }) => a.name)).toEqual(['Bruna Exemplo', 'Carlos Exemplo']);
    expectContract('GET', '/v1/athletes', mine);
    expectContract('GET', '/v1/athletes', await call('GET', '/v1/athletes?status=disabled', admin));
    expectContract('GET', '/v1/athletes', await call('GET', '/v1/athletes?q=bru', admin));
    expectContract('GET', '/v1/athletes', await call('GET', '/v1/athletes?status=x', admin)); // 400
    expectContract('GET', '/v1/athletes', await call('GET', '/v1/athletes'));
    const first = await call('GET', '/v1/athletes?limit=2', admin);
    expect(first.body.nextCursor).not.toBeNull();
    const second = await call('GET', `/v1/athletes?limit=2&cursor=${first.body.nextCursor}`, admin);
    expect(second.body.items.map((a: { name: string }) => a.name)).toEqual(['Carlos Exemplo', 'Diana Exemplo']);
    expect(second.body.nextCursor).toBeNull();
    expectContract('GET', '/v1/athletes', second);
    expectContract('GET', '/v1/athletes', await call('GET', '/v1/athletes?cursor=lixo', admin)); // 400
  });
  it('resumo: 200, 403 para treinador sem vínculo, 404 para id desconhecido ou mal escrito', async () => {
    await call('POST', '/__test/reset');
    const admin = await login('admin@exemplo.test');
    const coach = await login('aluno@exemplo.test');
    const ok = await call('GET', `/v1/athletes/${D1}`, admin);
    expect(ok.body.coach.name).toBe('Treinador Exemplo');
    expectContract('GET', '/v1/athletes/{athleteId}', ok);
    expectContract('GET', '/v1/athletes/{athleteId}', await call('GET', `/v1/athletes/${D4}`, admin)); // sem treinador
    expectContract('GET', '/v1/athletes/{athleteId}', await call('GET', `/v1/athletes/${D1}`, coach)); // 403
    expectContract('GET', '/v1/athletes/{athleteId}', await call('GET', `/v1/athletes/${crypto.randomUUID()}`, admin)); // 404
    expectContract('GET', '/v1/athletes/{athleteId}', await call('GET', '/v1/athletes/abc', admin)); // 404
    expectContract('GET', '/v1/athletes/{athleteId}', await call('GET', `/v1/athletes/${D1}`));
  });
  it('troca de treinador: 200, mesmo treinador, 422, 404, 400, 403, 409 e auditoria gravada', async () => {
    await call('POST', '/__test/reset');
    const admin = await login('admin@exemplo.test');
    const put = (id: string, token: string | undefined, body: unknown) => call('PUT', `/v1/team/athletes/${id}/coach`, token, body);
    const ok = await put(D1, admin, { coachId: C2 });
    expect(ok.body).toMatchObject({ athleteId: D1, coachId: C2, endedAt: null });
    expectContract('PUT', '/v1/team/athletes/{athleteId}/coach', ok);
    expect((await call('GET', `/v1/athletes/${D1}`, admin)).body.coach.name).toBe('Treinador Dois Exemplo');
    const same = await put(D1, admin, { coachId: C2 });
    expect(same.body.id).toBe(ok.body.id);
    expectContract('PUT', '/v1/team/athletes/{athleteId}/coach', same);
    expectContract('PUT', '/v1/team/athletes/{athleteId}/coach', await put(D1, admin, { coachId: D4 })); // 422: aluno não é treinador
    expectContract('PUT', '/v1/team/athletes/{athleteId}/coach', await put(crypto.randomUUID(), admin, { coachId: C2 })); // 404
    expectContract('PUT', '/v1/team/athletes/{athleteId}/coach', await put('x', admin, { coachId: C2 })); // 400
    expectContract('PUT', '/v1/team/athletes/{athleteId}/coach', await put(D1, admin, { coachId: 1 })); // 400
    expectContract('PUT', '/v1/team/athletes/{athleteId}/coach', await put(D1, await login('aluno@exemplo.test'), { coachId: C2 })); // 403
    expectContract('PUT', '/v1/team/athletes/{athleteId}/coach', await put(D1, undefined, { coachId: C2 })); // 401
    await call('POST', '/__test/conflict-next');
    expectContract('PUT', '/v1/team/athletes/{athleteId}/coach', await put(D1, admin, { coachId: C2 })); // 409
    const log = await call('GET', '/v1/team/audit?action=link.change', admin);
    expect(log.body.items[0].meta).toEqual({ fromCoachId: '0190a000-0000-7000-8000-0000000000c1', toCoachId: C2 });
  });
  it('auditoria: ordem, filtros, período com fim exclusivo, cursor, 400, 422 e 403', async () => {
    await call('POST', '/__test/reset');
    const admin = await login('admin@exemplo.test');
    const all = await call('GET', '/v1/team/audit', admin);
    expectContract('GET', '/v1/team/audit', all);
    const dates = all.body.items.map((i: { occurredAt: string }) => i.occurredAt);
    expect(dates).toEqual([...dates].sort().reverse());
    expect(all.body.items.find((i: { action: string }) => i.action === 'auth.login_failed').actorName).toBeNull();
    const one = await call('GET', '/v1/team/audit?action=link.change', admin);
    expect(one.body.items).toHaveLength(2);
    expect(one.body.items[0].subjectName).toBe('Aluno Um Exemplo');
    const day = await call('GET', '/v1/team/audit?from=2026-12-10T00:00:00-03:00&to=2026-12-11T00:00:00-03:00', admin);
    expect(day.body.items).toHaveLength(2);
    const upTo = await call('GET', '/v1/team/audit?to=2026-12-10T15:00:00.000Z', admin); // fim exclusivo
    expect(upTo.body.items.map((i: { id: string }) => i.id)).not.toContain('0190a000-0000-7000-8000-0000000000e3');
    const p1 = await call('GET', '/v1/team/audit?limit=4', admin);
    const p2 = await call('GET', `/v1/team/audit?limit=4&cursor=${p1.body.nextCursor}`, admin);
    expect([...p1.body.items, ...p2.body.items]).toHaveLength(6);
    expect(p2.body.nextCursor).toBeNull();
    expectContract('GET', '/v1/team/audit', p2);
    expectContract('GET', '/v1/team/audit', await call('GET', '/v1/team/audit?action=nada', admin)); // 400
    expectContract('GET', '/v1/team/audit', await call('GET', '/v1/team/audit?actorId=x', admin)); // 400
    expectContract('GET', '/v1/team/audit', await call('GET', '/v1/team/audit?from=ontem', admin)); // 400
    expectContract('GET', '/v1/team/audit', await call('GET', '/v1/team/audit?from=2026-12-11T00:00:00-03:00&to=2026-12-10T00:00:00-03:00', admin)); // 422
    expectContract('GET', '/v1/team/audit', await call('GET', '/v1/team/audit?from=2025-01-01T00:00:00-03:00&to=2026-12-10T00:00:00-03:00', admin)); // 422
    expectContract('GET', '/v1/team/audit', await call('GET', '/v1/team/audit', await login('aluno@exemplo.test'))); // 403
    expectContract('GET', '/v1/team/audit', await call('GET', '/v1/team/audit'));
  });
});

// ---- catalog (HIST-ET-009): rotas 40 a 46 ----
describe('servidor falso: catálogo de exercícios (rotas 40 a 46)', () => {
  const BACK_SQUAT = '0190a000-0000-7000-8000-00000000f001';
  const GOBLET = '0190a000-0000-7000-8000-00000000f002';
  const AIR_SQUAT = '0190a000-0000-7000-8000-00000000f003';
  const TEAM_ROW = '0190a000-0000-7000-8000-00000000f020';
  const TEAM_OLD = '0190a000-0000-7000-8000-00000000f021';
  const valid = { namePt: 'Remada Nova Exemplo', patternCode: 'pull_h', kind: 'strength', stressRegions: ['upper_back'], equipment: ['dumbbell'] };
  const names = (r: { body: { items: { namePt: string }[] } }) => r.body.items.map((i) => i.namePt);

  it('meta: igual para os três papéis, com 17 equipamentos, 16 padrões, 10 formatos e 7 intenções; 401 sem sessão', async () => {
    await call('POST', '/__test/reset');
    const metas = [];
    for (const email of ['admin@exemplo.test', 'aluno@exemplo.test', 'aluno-app@exemplo.test']) {
      const r = await call('GET', '/v1/catalog/meta', await login(email));
      expect(r.status).toBe(200);
      expectContract('GET', '/v1/catalog/meta', r);
      metas.push(r.body);
    }
    expect(metas[1]).toEqual(metas[0]);
    expect(metas[2]).toEqual(metas[0]);
    expect(metas[0]).toMatchObject({ methodVersion: 'method-v1' });
    expect([metas[0].equipment.length, metas[0].patterns.length, metas[0].formats.length, metas[0].intents.length]).toEqual([17, 16, 10, 7]);
    expectContract('GET', '/v1/catalog/meta', await call('GET', '/v1/catalog/meta'));
  });
  it('lista: filtros, ordem, cursor sem dado de pessoa, arquivados por papel e erros 400 e 422', async () => {
    await call('POST', '/__test/reset');
    const coach = await login('aluno@exemplo.test');
    const student = await login('aluno-app@exemplo.test');
    const all = await call('GET', '/v1/catalog/exercises', coach);
    expectContract('GET', '/v1/catalog/exercises', all);
    expect(names(all)).not.toContain('Exercício antigo');
    const sorted = [...names(all)].sort((a, b) => a.normalize('NFD').localeCompare(b.normalize('NFD')));
    expect(names(all)).toEqual(sorted);
    expect(names(await call('GET', '/v1/catalog/exercises?q=AGÁCHAMENTO', coach))).toEqual(['Agachamento costas', 'Agachamento goblet', 'Agachamento livre']);
    expect(names(await call('GET', '/v1/catalog/exercises?pattern=hinge', coach))).toEqual(['Levantamento terra', 'Swing com kettlebell']);
    expect(names(await call('GET', '/v1/catalog/exercises?kind=cardio', coach))).toEqual([]);
    expect(names(await call('GET', '/v1/catalog/exercises?equipment=kettlebell,dumbbell', coach))).toEqual(['Agachamento goblet', 'Remada da equipe', 'Swing com kettlebell']);
    expect(names(await call('GET', '/v1/catalog/exercises?includeArchived=true', coach))).toContain('Exercício antigo');
    expect(names(await call('GET', '/v1/catalog/exercises?includeArchived=true', student))).not.toContain('Exercício antigo');
    await call('POST', '/__test/seed-exercises', undefined, { count: 60 });
    const p1 = await call('GET', '/v1/catalog/exercises?limit=50', coach);
    expect(p1.body.items).toHaveLength(50);
    expect(JSON.stringify(Buffer.from(p1.body.nextCursor, 'base64url').toString())).not.toMatch(/Exerc/);
    const p2 = await call('GET', `/v1/catalog/exercises?limit=50&cursor=${p1.body.nextCursor}`, coach);
    expectContract('GET', '/v1/catalog/exercises', p2);
    expect(new Set([...p1.body.items, ...p2.body.items].map((i: { id: string }) => i.id)).size).toBe(p1.body.items.length + p2.body.items.length);
    expect(p2.body.nextCursor).toBeNull();
    for (const bad of ['kind=x', 'limit=0', 'limit=101', 'cursor=lixo', 'includeArchived=talvez']) expectContract('GET', '/v1/catalog/exercises', await call('GET', `/v1/catalog/exercises?${bad}`, coach)); // 400
    for (const bad of ['pattern=nao_existe', 'equipment=barbell,nao_existe']) expect((await call('GET', `/v1/catalog/exercises?${bad}`, coach)).status).toBe(422);
    expectContract('GET', '/v1/catalog/exercises', await call('GET', '/v1/catalog/exercises?pattern=nao_existe', coach));
    expectContract('GET', '/v1/catalog/exercises', await call('GET', '/v1/catalog/exercises'));
  });
  it('detalhe: 200, 400 para id malformado, 404 para id desconhecido e para arquivado visto por aluno', async () => {
    await call('POST', '/__test/reset');
    const coach = await login('aluno@exemplo.test');
    const student = await login('aluno-app@exemplo.test');
    const ok = await call('GET', `/v1/catalog/exercises/${BACK_SQUAT}`, student);
    expect(ok.body.substitutes).toHaveLength(1);
    expectContract('GET', '/v1/catalog/exercises/{id}', ok);
    expectContract('GET', '/v1/catalog/exercises/{id}', await call('GET', `/v1/catalog/exercises/${TEAM_OLD}`, coach));
    const hidden = await call('GET', `/v1/catalog/exercises/${TEAM_OLD}`, student);
    expect(hidden.status).toBe(404);
    expectContract('GET', '/v1/catalog/exercises/{id}', hidden);
    expectContract('GET', '/v1/catalog/exercises/{id}', await call('GET', `/v1/catalog/exercises/${crypto.randomUUID()}`, coach));
    expectContract('GET', '/v1/catalog/exercises/{id}', await call('GET', '/v1/catalog/exercises/x', coach));
    expectContract('GET', '/v1/catalog/exercises/{id}', await call('GET', `/v1/catalog/exercises/${BACK_SQUAT}`));
  });
  it('criar: 201 com slug e consulta gerados; 400, 403, 409 e 422 no formato do contrato', async () => {
    await call('POST', '/__test/reset');
    const coach = await login('aluno@exemplo.test');
    const made = await call('POST', '/v1/catalog/exercises', coach, { ...valid, namePt: 'Agachamento Búlgaro Exemplo' });
    expect(made.status).toBe(201);
    expect(made.body).toMatchObject({ slug: 'agachamento_bulgaro_exemplo', scope: 'team', archived: false, videoQuery: 'agachamento bulgaro exemplo execucao', highImpact: false, isTechnique: false });
    expectContract('POST', '/v1/catalog/exercises', made);
    expect((await call('POST', '/v1/catalog/exercises', coach, { ...valid, namePt: 'Agachamento Búlgaro Exemplo' })).body.error.code).toBe('EXERCISE_NAME_TAKEN');
    expectContract('POST', '/v1/catalog/exercises', await call('POST', '/v1/catalog/exercises', coach, { ...valid, namePt: 'AGACHAMENTO LIVRE' })); // 409: nome de exercício da plataforma
    for (const bad of [{ ...valid, stressRegions: [] }, { ...valid, stressRegions: ['other'] }, { ...valid, stressRegions: ['hip', 'hip'] }, { ...valid, namePt: '' }, { ...valid, kind: 'x' }, { ...valid, equipment: 'barbell' }, { ...valid, stressRegions: undefined }]) {
      const r = await call('POST', '/v1/catalog/exercises', coach, bad);
      expect(r.status).toBe(400);
      expectContract('POST', '/v1/catalog/exercises', r);
    }
    for (const bad of [{ ...valid, videoQuery: 'ruim & ruim execucao' }, { ...valid, patternCode: 'nao_existe' }, { ...valid, equipment: ['nao_existe'] }]) {
      const r = await call('POST', '/v1/catalog/exercises', coach, { ...bad, namePt: 'Outro Nome Exemplo' });
      expect(r.status).toBe(422);
      expectContract('POST', '/v1/catalog/exercises', r);
    }
    expectContract('POST', '/v1/catalog/exercises', await call('POST', '/v1/catalog/exercises', await login('aluno-app@exemplo.test'), valid)); // 403
    expectContract('POST', '/v1/catalog/exercises', await call('POST', '/v1/catalog/exercises', undefined, valid)); // 401
  });
  it('editar e arquivar: base dá 403 EXERCISE_READONLY; 404, 409 e repetir o arquivo dá 204', async () => {
    await call('POST', '/__test/reset');
    const coach = await login('aluno@exemplo.test');
    const ok = await call('PATCH', `/v1/catalog/exercises/${TEAM_ROW}`, coach, { namePt: 'Remada Renomeada', stressRegions: ['hip', 'knee'] });
    expect(ok.body).toMatchObject({ namePt: 'Remada Renomeada', stressRegions: ['hip', 'knee'] });
    expectContract('PATCH', '/v1/catalog/exercises/{id}', ok);
    const base = await call('PATCH', `/v1/catalog/exercises/${BACK_SQUAT}`, coach, { namePt: 'X' });
    expect(base.body.error.code).toBe('EXERCISE_READONLY');
    expectContract('PATCH', '/v1/catalog/exercises/{id}', base);
    expectContract('PATCH', '/v1/catalog/exercises/{id}', await call('PATCH', `/v1/catalog/exercises/${TEAM_ROW}`, coach, { namePt: 'Agachamento livre' })); // 409
    expectContract('PATCH', '/v1/catalog/exercises/{id}', await call('PATCH', `/v1/catalog/exercises/${TEAM_ROW}`, coach, {})); // 400
    expectContract('PATCH', '/v1/catalog/exercises/{id}', await call('PATCH', `/v1/catalog/exercises/${TEAM_ROW}`, coach, { stressRegions: [] })); // 400
    expectContract('PATCH', '/v1/catalog/exercises/{id}', await call('PATCH', `/v1/catalog/exercises/${TEAM_ROW}`, coach, { videoQuery: 'ruim' })); // 422
    expectContract('PATCH', '/v1/catalog/exercises/{id}', await call('PATCH', `/v1/catalog/exercises/${crypto.randomUUID()}`, coach, { namePt: 'X' })); // 404
    expectContract('PATCH', '/v1/catalog/exercises/{id}', await call('PATCH', `/v1/catalog/exercises/${TEAM_ROW}`, await login('aluno-app@exemplo.test'), { namePt: 'X' })); // 403
    expectContract('DELETE', '/v1/catalog/exercises/{id}', await call('DELETE', `/v1/catalog/exercises/${BACK_SQUAT}`, coach)); // 403
    for (let i = 0; i < 2; i += 1) {
      const r = await call('DELETE', `/v1/catalog/exercises/${TEAM_ROW}`, coach);
      expect(r.status).toBe(204);
      expectContract('DELETE', '/v1/catalog/exercises/{id}', r);
    }
    expect((await call('GET', `/v1/catalog/exercises/${TEAM_ROW}`, coach)).body.archived).toBe(true);
    expectContract('DELETE', '/v1/catalog/exercises/{id}', await call('DELETE', `/v1/catalog/exercises/${crypto.randomUUID()}`, coach)); // 404
  });
  it('substitutos: troca a lista inteira; 422 com details de um objeto; tirar o equipamento apaga o substituto', async () => {
    await call('POST', '/__test/reset');
    const coach = await login('aluno@exemplo.test');
    const mine = await call('POST', '/v1/catalog/exercises', coach, { ...valid, namePt: 'Remada Com Troca Exemplo', equipment: ['barbell', 'dumbbell'] });
    const id = mine.body.id as string;
    const put = (substitutes: unknown, who = coach, target = id) => call('PUT', `/v1/catalog/exercises/${target}/substitutes`, who, { substitutes });
    const ok = await put([{ missingEquipmentCode: 'barbell', substituteId: AIR_SQUAT }]);
    expect(ok.body.substitutes).toEqual([{ missingEquipmentCode: 'barbell', substitute: { id: AIR_SQUAT, slug: 'air_squat', namePt: 'Agachamento livre' } }]);
    expectContract('PUT', '/v1/catalog/exercises/{id}/substitutes', ok);
    const cases: [string, unknown][] = [
      ['requires_missing', [{ missingEquipmentCode: 'barbell', substituteId: BACK_SQUAT }]], ['self', [{ missingEquipmentCode: 'barbell', substituteId: id }]],
      ['not_required', [{ missingEquipmentCode: 'rings', substituteId: AIR_SQUAT }]], ['not_found', [{ missingEquipmentCode: 'barbell', substituteId: crypto.randomUUID() }]],
      ['archived', [{ missingEquipmentCode: 'barbell', substituteId: TEAM_OLD }]],
      ['duplicate', [{ missingEquipmentCode: 'barbell', substituteId: AIR_SQUAT }, { missingEquipmentCode: 'barbell', substituteId: GOBLET }]],
    ];
    for (const [reason, body] of cases) {
      const r = await put(body);
      expect(r.status, reason).toBe(422);
      expect(r.body.error.details).toHaveLength(1);
      expect(r.body.error.details[0].reason).toBe(reason);
      expectContract('PUT', '/v1/catalog/exercises/{id}/substitutes', r);
    }
    expect((await call('GET', `/v1/catalog/exercises/${id}`, coach)).body.substitutes).toHaveLength(1); // nada foi gravado pelos erros
    const cut = await call('PATCH', `/v1/catalog/exercises/${id}`, coach, { equipment: ['dumbbell'] });
    expect(cut.body.substitutes).toEqual([]);
    expectContract('PUT', '/v1/catalog/exercises/{id}/substitutes', await put('x')); // 400
    expectContract('PUT', '/v1/catalog/exercises/{id}/substitutes', await put([], coach, BACK_SQUAT)); // 403
    expectContract('PUT', '/v1/catalog/exercises/{id}/substitutes', await put([], coach, crypto.randomUUID())); // 404
    expectContract('PUT', '/v1/catalog/exercises/{id}/substitutes', await put([], await login('aluno-app@exemplo.test'))); // 403
    const empty = await put([]);
    expect(empty.body).toEqual({ substitutes: [] });
    expectContract('PUT', '/v1/catalog/exercises/{id}/substitutes', empty);
  });
});

// ---- wods (HIST-ET-021): rotas 69 a 80 ----
describe('servidor falso: turmas, WOD e quadro (rotas 69 a 80)', () => {
  const D1 = '0190a000-0000-7000-8000-0000000000d1'; // aluno de outro treinador
  const D2 = '0190a000-0000-7000-8000-0000000000d2';
  const D3 = '0190a000-0000-7000-8000-0000000000d3';
  const D4 = '0190a000-0000-7000-8000-0000000000d4'; // sem treinador
  const AIR = '0190a000-0000-7000-8000-00000000f003';
  const ARCHIVED_EXERCISE = '0190a000-0000-7000-8000-00000000f021';
  const COHORT_MORNING = '0190a000-0000-7000-8000-c0c000000001';
  const WOD_PUBLISHED = '0190a000-0000-7000-8000-b0d000000001';
  const WOD_DRAFT = '0190a000-0000-7000-8000-b0d000000002';
  const mv = (over: Record<string, unknown> = {}) => ({ exerciseId: AIR, reps: 10, durationSec: null, distanceM: null, calories: null, rxText: null, scaledExerciseId: null, scaledText: null, ...over });
  const wodBody = (over: Record<string, unknown> = {}) => ({
    title: 'Treino de teste', format: 'for_time', formatParams: { minutes: null, rounds: null, step: null, everyMin: null, times: null }, timeCapSec: null, modality: 'solo',
    pairSplit: null, cohortId: null, notes: null, blocks: [{ title: null, description: null, movements: [mv()] }], ...over,
  });
  const key = () => crypto.randomUUID();
  const publish = (wod: string, token: string, k: string | undefined, body: unknown = {}) => call('POST', `/v1/wods/${wod}/publish`, token, body, k ? { 'idempotency-key': k } : {});
  const who = async () => ({ coach: await login('aluno@exemplo.test'), admin: await login('admin@exemplo.test'), student: await login('aluno-app@exemplo.test') });

  it('turmas: o treinador vê só os alunos dele e o total inteiro; o administrador vê todos; arquivadas só com archived=true', async () => {
    await call('POST', '/__test/reset');
    const { coach, admin } = await who();
    const mine = await call('GET', '/v1/cohorts', coach);
    expect(mine.status).toBe(200);
    expectContract('GET', '/v1/cohorts', mine);
    expect(mine.body.items.map((c: { name: string }) => c.name)).toEqual(['Turma da noite', 'Turma da manhã']);
    const morning = mine.body.items.find((c: { id: string }) => c.id === COHORT_MORNING);
    expect(morning.memberCount).toBe(3);
    expect(morning.members.map((m: { name: string }) => m.name)).toEqual(['Bruna Exemplo', 'Carlos Exemplo']);
    const all = await call('GET', '/v1/cohorts', admin);
    expectContract('GET', '/v1/cohorts', all);
    expect(all.body.items.find((c: { id: string }) => c.id === COHORT_MORNING).members).toHaveLength(3);
    const archived = await call('GET', '/v1/cohorts?archived=true', coach);
    expectContract('GET', '/v1/cohorts', archived);
    expect(archived.body.items.map((c: { name: string }) => c.name)).toEqual(['Turma antiga']);
    const first = await call('GET', '/v1/cohorts?limit=1', coach);
    expect(first.body.nextCursor).not.toBeNull();
    const second = await call('GET', `/v1/cohorts?limit=1&cursor=${first.body.nextCursor}`, coach);
    expect(second.body.items.map((c: { name: string }) => c.name)).toEqual(['Turma da manhã']);
    for (const bad of ['archived=x', 'limit=0', 'limit=101', 'cursor=lixo']) { const r = await call('GET', `/v1/cohorts?${bad}`, coach); expect(r.status).toBe(400); expectContract('GET', '/v1/cohorts', r); }
    expectContract('GET', '/v1/cohorts', await call('GET', '/v1/cohorts', (await who()).student)); // 403
    expectContract('GET', '/v1/cohorts', await call('GET', '/v1/cohorts')); // 401
  });
  it('criar turma: 201; nome repetido 409; aluno de outro treinador ou sem vínculo 404; administrador 403', async () => {
    await call('POST', '/__test/reset');
    const { coach, admin } = await who();
    const made = await call('POST', '/v1/cohorts', coach, { name: ' Turma Nova ', athleteIds: [D2] });
    expect(made.status).toBe(201);
    expect(made.body).toMatchObject({ name: 'Turma Nova', memberCount: 1, members: [{ athleteId: D2, name: 'Bruna Exemplo' }] });
    expectContract('POST', '/v1/cohorts', made);
    expectContract('POST', '/v1/cohorts', await call('POST', '/v1/cohorts', coach, { name: 'TURMA nova', athleteIds: [] })); // 409
    expect((await call('POST', '/v1/cohorts', coach, { name: 'Turma da manhã', athleteIds: [] })).body.error.code).toBe('CONFLICT');
    expect((await call('POST', '/v1/cohorts', coach, { name: 'Turma antiga', athleteIds: [] })).status).toBe(201); // nome de turma arquivada pode voltar
    for (const ids of [[D1], [D4], [crypto.randomUUID()]]) {
      const r = await call('POST', '/v1/cohorts', coach, { name: 'Outra Turma', athleteIds: ids });
      expect(r.status).toBe(404);
      expectContract('POST', '/v1/cohorts', r);
    }
    for (const bad of [{ name: '', athleteIds: [] }, { name: 'x', athleteIds: [D2, D2] }, { name: 'x', athleteIds: 'a' }, { name: 'x'.repeat(81), athleteIds: [] }]) {
      const r = await call('POST', '/v1/cohorts', coach, bad);
      expect(r.status).toBe(400);
      expectContract('POST', '/v1/cohorts', r);
    }
    expectContract('POST', '/v1/cohorts', await call('POST', '/v1/cohorts', admin, { name: 'Turma do Admin', athleteIds: [] })); // 403
    expectContract('POST', '/v1/cohorts', await call('POST', '/v1/cohorts', undefined, { name: 'x', athleteIds: [] })); // 401
  });
  it('renomear, trocar alunos e arquivar: quem não é visível ao treinador continua na turma', async () => {
    await call('POST', '/__test/reset');
    const { coach, admin } = await who();
    const url = (suffix = '') => `/v1/cohorts/${COHORT_MORNING}${suffix}`;
    const renamed = await call('PATCH', url(), coach, { name: 'Manhã Nova' });
    expect(renamed.body.name).toBe('Manhã Nova');
    expectContract('PATCH', '/v1/cohorts/{cohortId}', renamed);
    expect((await call('PATCH', url(), coach, { name: 'Turma da noite' })).body.error.code).toBe('CONFLICT');
    expectContract('PATCH', '/v1/cohorts/{cohortId}', await call('PATCH', url(), coach, { name: 'Turma da noite' }));
    for (const [id, token, body, status] of [[COHORT_MORNING, coach, {}, 400], [COHORT_MORNING, coach, { name: '' }, 400], ['x', coach, { name: 'a' }, 400], [crypto.randomUUID(), coach, { name: 'a' }, 404], [COHORT_MORNING, admin, { name: 'a' }, 403]] as const) {
      const r = await call('PATCH', `/v1/cohorts/${id}`, token, body);
      expect(r.status).toBe(status);
      expectContract('PATCH', '/v1/cohorts/{cohortId}', r);
    }
    const members = await call('PUT', url('/members'), coach, { athleteIds: [D2] });
    expect(members.status).toBe(200);
    expect(members.body.members.map((m: { athleteId: string }) => m.athleteId)).toEqual([D2]);
    expect(members.body.memberCount).toBe(2); // o aluno do outro treinador continua
    expectContract('PUT', '/v1/cohorts/{cohortId}/members', members);
    expect((await call('GET', '/v1/cohorts', admin)).body.items.find((c: { id: string }) => c.id === COHORT_MORNING).members.map((m: { athleteId: string }) => m.athleteId).sort()).toEqual([D1, D2]);
    expect((await call('PUT', url('/members'), coach, { athleteIds: [D2, D3] })).body.memberCount).toBe(3);
    for (const [body, status] of [[{ athleteIds: [D4] }, 404], [{ athleteIds: [D2, D2] }, 400], [{}, 400]] as const) {
      const r = await call('PUT', url('/members'), coach, body);
      expect(r.status).toBe(status);
      expectContract('PUT', '/v1/cohorts/{cohortId}/members', r);
    }
    expectContract('PUT', '/v1/cohorts/{cohortId}/members', await call('PUT', url('/members'), admin, { athleteIds: [] })); // 403
    const gone = await call('DELETE', url(), coach);
    expect(gone.status).toBe(204);
    expectContract('DELETE', '/v1/cohorts/{cohortId}', gone);
    expectContract('DELETE', '/v1/cohorts/{cohortId}', await call('DELETE', url(), coach)); // 404
    expectContract('DELETE', '/v1/cohorts/{cohortId}', await call('DELETE', '/v1/cohorts/x', coach)); // 400
    expectContract('DELETE', '/v1/cohorts/{cohortId}', await call('DELETE', url(), admin)); // 403
    expect((await call('GET', '/v1/cohorts?archived=true', coach)).body.items.map((c: { id: string }) => c.id)).toContain(COHORT_MORNING);
  });

  it('lista de WOD: filtro de estado, paginação e papéis', async () => {
    await call('POST', '/__test/reset');
    const { coach, admin, student } = await who();
    const all = await call('GET', '/v1/wods', coach);
    expect(all.status).toBe(200);
    expectContract('GET', '/v1/wods', all);
    expect(all.body.items.map((w: { title: string }) => w.title)).toEqual(['Treino de segunda', 'Treino de sexta']);
    expect(all.body.items[1]).toMatchObject({ state: 'published', cohortName: 'Turma da manhã' });
    expect((await call('GET', '/v1/wods?state=draft', coach)).body.items).toHaveLength(1);
    expectContract('GET', '/v1/wods', await call('GET', '/v1/wods?state=archived', coach));
    await call('POST', '/__test/seed-wods', undefined, { count: 60 });
    const p1 = await call('GET', '/v1/wods?limit=50', coach);
    expect(p1.body.items).toHaveLength(50);
    const p2 = await call('GET', `/v1/wods?limit=50&cursor=${p1.body.nextCursor}`, coach);
    expect(p2.body.items).toHaveLength(12);
    expect(p2.body.nextCursor).toBeNull();
    expectContract('GET', '/v1/wods', p2);
    for (const bad of ['state=x', 'limit=0', 'cursor=lixo']) { const r = await call('GET', `/v1/wods?${bad}`, coach); expect(r.status).toBe(400); expectContract('GET', '/v1/wods', r); }
    expectContract('GET', '/v1/wods', await call('GET', '/v1/wods', admin)); // 403
    expectContract('GET', '/v1/wods', await call('GET', '/v1/wods', student)); // 403
    expectContract('GET', '/v1/wods', await call('GET', '/v1/wods')); // 401
  });
  it('criar WOD: trio com 20 repetições dá 422 R11 e nada é gravado; 21 dá 201 com "7 por atleta"', async () => {
    await call('POST', '/__test/reset');
    const { coach, admin } = await who();
    const bad = await call('POST', '/v1/wods', coach, wodBody({ modality: 'trio', blocks: [{ title: null, description: null, movements: [mv({ reps: 20 })] }] }));
    expect(bad.status).toBe(422);
    expect(bad.body.error.code).toBe('WOD_RULE_VIOLATION');
    expect(bad.body.error.details).toEqual([{ rule: 'R11', path: 'blocks.0.movements.0.reps' }]);
    expectContract('POST', '/v1/wods', bad);
    expect((await call('GET', '/v1/wods', coach)).body.items).toHaveLength(2);
    const ok = await call('POST', '/v1/wods', coach, wodBody({ modality: 'trio', blocks: [{ title: null, description: null, movements: [mv({ reps: 21 })] }] }));
    expect(ok.status).toBe(201);
    expect(ok.body).toMatchObject({ state: 'draft', footerSplit: '7 por atleta', publishedAt: null });
    expect(ok.body.blocks[0].movements[0]).toMatchObject({ position: 1, exerciseName: 'Agachamento livre', reps: 21 });
    expectContract('POST', '/v1/wods', ok);
    expectContract('POST', '/v1/wods', await call('POST', '/v1/wods', admin, wodBody())); // 403
    expectContract('POST', '/v1/wods', await call('POST', '/v1/wods', undefined, wodBody())); // 401
  });
  it('criar WOD: dupla, limite de página, exercício arquivado, parâmetros do formato e corpo inválido', async () => {
    await call('POST', '/__test/reset');
    const { coach } = await who();
    const rule = async (over: Record<string, unknown>, expected: unknown[]) => {
      const r = await call('POST', '/v1/wods', coach, wodBody(over));
      expect(r.status).toBe(422);
      expect(r.body.error.details).toEqual(expected);
      expectContract('POST', '/v1/wods', r);
    };
    await rule({ modality: 'pair' }, [{ rule: 'FORMAT', path: 'pairSplit' }]);
    await rule({ modality: 'solo', pairSplit: 'alternate' }, [{ rule: 'FORMAT', path: 'pairSplit' }]);
    const seven = Array.from({ length: 7 }, () => mv());
    await rule({ blocks: [{ title: null, description: null, movements: seven }, { title: null, description: null, movements: seven }] }, [{ rule: 'R07', path: 'blocks' }]);
    const six = Array.from({ length: 6 }, () => mv());
    expect((await call('POST', '/v1/wods', coach, wodBody({ blocks: [{ title: null, description: null, movements: seven }, { title: null, description: null, movements: six }] }))).status).toBe(201); // 13 passam
    await rule({ blocks: [{ title: null, description: null, movements: [mv({ exerciseId: ARCHIVED_EXERCISE })] }] }, [{ rule: 'R10', path: 'blocks.0.movements.0.exerciseId' }]);
    await rule({ format: 'amrap' }, [{ rule: 'FORMAT', path: 'formatParams.minutes' }]);
    await rule({ format: 'intervals', formatParams: { minutes: null, rounds: null, step: null, everyMin: 3, times: 1 } }, [{ rule: 'FORMAT', path: 'formatParams.times' }]);
    const okPair = await call('POST', '/v1/wods', coach, wodBody({ modality: 'pair', pairSplit: 'alternate' }));
    expect(okPair.body.footerSplit).toBe('Dupla: revezam');
    for (const over of [{ title: '' }, { format: 'rounds_for_time' }, { blocks: [] }, { timeCapSec: 59 }, { blocks: [{ title: null, description: null, movements: [mv({ reps: null })] }] }, { formatParams: {} }]) {
      const r = await call('POST', '/v1/wods', coach, wodBody(over));
      expect(r.status, JSON.stringify(over)).toBe(400);
      expectContract('POST', '/v1/wods', r);
    }
    expectContract('POST', '/v1/wods', await call('POST', '/v1/wods', coach, wodBody({ cohortId: crypto.randomUUID() }))); // 404
  });
  it('um WOD: devolve a estrutura e as sugestões de conversão só com contagem, nunca com nome de aluno', async () => {
    await call('POST', '/__test/reset');
    const { coach, admin } = await who();
    const one = await call('GET', `/v1/wods/${WOD_PUBLISHED}`, coach);
    expect(one.body.conversions).toEqual([]);
    expect(one.body.wod).toMatchObject({ title: 'Treino de sexta', cohortName: 'Turma da manhã', timeCapSec: 1200 });
    expectContract('GET', '/v1/wods/{wodId}', one);
    const seed = await call('POST', '/__test/seed-bike-wod');
    const bike = await call('GET', `/v1/wods/${seed.body.wodId}`, coach);
    expect(bike.body.conversions).toEqual([{ blockPosition: 1, movementPosition: 1, exerciseId: '0190a000-0000-7000-8000-00000000f030', missingEquipment: 'bike', athletesMissing: 2, conversion: 'Corrida de 200 m' }]);
    expect(JSON.stringify(bike.body.conversions)).not.toMatch(/Bruna|Carlos|Aluno Um|Diana/);
    expectContract('GET', '/v1/wods/{wodId}', bike);
    expectContract('GET', '/v1/wods/{wodId}', await call('GET', `/v1/wods/${crypto.randomUUID()}`, coach)); // 404
    expectContract('GET', '/v1/wods/{wodId}', await call('GET', '/v1/wods/x', coach)); // 400
    expectContract('GET', '/v1/wods/{wodId}', await call('GET', `/v1/wods/${WOD_DRAFT}`, admin)); // 403
    expectContract('GET', '/v1/wods/{wodId}', await call('GET', `/v1/wods/${WOD_DRAFT}`)); // 401
  });
  it('editar: troca a estrutura inteira do rascunho; WOD publicado dá 409 WOD_NOT_EDITABLE', async () => {
    await call('POST', '/__test/reset');
    const { coach, admin } = await who();
    const edit = await call('PUT', `/v1/wods/${WOD_DRAFT}`, coach, wodBody({ title: 'Novo título', blocks: [{ title: 'B', description: null, movements: [mv({ reps: null, calories: 12 })] }] }));
    expect(edit.status).toBe(200);
    expect(edit.body.title).toBe('Novo título');
    expect(edit.body.blocks).toHaveLength(1);
    expect(edit.body.blocks[0].movements[0]).toMatchObject({ reps: null, calories: 12 });
    expectContract('PUT', '/v1/wods/{wodId}', edit);
    const locked = await call('PUT', `/v1/wods/${WOD_PUBLISHED}`, coach, wodBody());
    expect(locked.body.error.code).toBe('WOD_NOT_EDITABLE');
    expectContract('PUT', '/v1/wods/{wodId}', locked);
    expect((await call('GET', `/v1/wods/${WOD_PUBLISHED}`, coach)).body.wod.title).toBe('Treino de sexta');
    expectContract('PUT', '/v1/wods/{wodId}', await call('PUT', `/v1/wods/${WOD_DRAFT}`, coach, wodBody({ modality: 'trio', blocks: [{ title: null, description: null, movements: [mv({ reps: 20 })] }] }))); // 422
    expectContract('PUT', '/v1/wods/{wodId}', await call('PUT', `/v1/wods/${WOD_DRAFT}`, coach, {})); // 400
    expectContract('PUT', '/v1/wods/{wodId}', await call('PUT', `/v1/wods/${crypto.randomUUID()}`, coach, wodBody())); // 404
    expectContract('PUT', '/v1/wods/{wodId}', await call('PUT', `/v1/wods/${WOD_DRAFT}`, admin, wodBody())); // 403
  });
  it('publicar: exige Idempotency-Key; a mesma chave devolve a mesma resposta; outra chave num WOD publicado dá 409', async () => {
    await call('POST', '/__test/reset');
    const { coach, admin } = await who();
    const missing = await publish(WOD_DRAFT, coach, undefined);
    expect(missing.status).toBe(422);
    expectContract('POST', '/v1/wods/{wodId}/publish', missing);
    expectContract('POST', '/v1/wods/{wodId}/publish', await publish(WOD_DRAFT, coach, 'nao-e-uuid'));
    const k = key();
    const first = await publish(WOD_DRAFT, coach, k, { cohortId: COHORT_MORNING });
    expect(first.status).toBe(200);
    expect(first.body).toMatchObject({ state: 'published', cohortName: 'Turma da manhã' });
    expect(first.body.publishedAt).not.toBeNull();
    expectContract('POST', '/v1/wods/{wodId}/publish', first);
    const again = await publish(WOD_DRAFT, coach, k, { cohortId: COHORT_MORNING });
    expect(again.status).toBe(200);
    expect(again.body).toEqual(first.body);
    const reused = await publish(WOD_DRAFT, coach, k, { cohortId: null });
    expect(reused.body.error.code).toBe('IDEMPOTENCY_KEY_REUSED');
    expectContract('POST', '/v1/wods/{wodId}/publish', reused);
    const other = await publish(WOD_DRAFT, coach, key(), { cohortId: COHORT_MORNING });
    expect(other.body.error.code).toBe('WOD_NOT_EDITABLE');
    expectContract('POST', '/v1/wods/{wodId}/publish', other);
    expect((await call('GET', '/__test/wods-publish-log')).body.filter((x: { wodId: string }) => x.wodId === WOD_DRAFT)).toHaveLength(4);
    expectContract('POST', '/v1/wods/{wodId}/publish', await publish(crypto.randomUUID(), coach, key())); // 404
    expectContract('POST', '/v1/wods/{wodId}/publish', await publish('x', coach, key())); // 400
    expectContract('POST', '/v1/wods/{wodId}/publish', await publish(WOD_DRAFT, admin, key())); // 403
    expectContract('POST', '/v1/wods/{wodId}/publish', await publish(WOD_DRAFT, '', key())); // 401
  });
  it('publicar: turma arquivada ou inexistente dá 404; a resposta perdida na rede não duplica a publicação', async () => {
    await call('POST', '/__test/reset');
    const { coach } = await who();
    const gone = await publish(WOD_DRAFT, coach, key(), { cohortId: '0190a000-0000-7000-8000-c0c000000003' });
    expect(gone.status).toBe(404);
    expectContract('POST', '/v1/wods/{wodId}/publish', gone);
    await call('POST', '/__test/wods-drop-next');
    const k = key();
    await expect(publish(WOD_DRAFT, coach, k)).rejects.toThrow(); // a resposta se perde
    const retry = await publish(WOD_DRAFT, coach, k);
    expect(retry.status).toBe(200);
    expect(retry.body.state).toBe('published');
    expect((await call('GET', '/v1/wods?state=published', coach)).body.items.filter((w: { id: string }) => w.id === WOD_DRAFT)).toHaveLength(1);
  });
  it('duplicar: cria rascunho com o título "(cópia)" e não muda o original', async () => {
    await call('POST', '/__test/reset');
    const { coach, admin } = await who();
    const copy = await call('POST', `/v1/wods/${WOD_PUBLISHED}/duplicate`, coach);
    expect(copy.status).toBe(201);
    expect(copy.body).toMatchObject({ title: 'Treino de sexta (cópia)', state: 'draft', cohortId: COHORT_MORNING, publishedAt: null });
    expect(copy.body.id).not.toBe(WOD_PUBLISHED);
    expectContract('POST', '/v1/wods/{wodId}/duplicate', copy);
    expect((await call('GET', `/v1/wods/${WOD_PUBLISHED}`, coach)).body.wod).toMatchObject({ title: 'Treino de sexta', state: 'published' });
    expectContract('POST', '/v1/wods/{wodId}/duplicate', await call('POST', `/v1/wods/${crypto.randomUUID()}/duplicate`, coach)); // 404
    expectContract('POST', '/v1/wods/{wodId}/duplicate', await call('POST', `/v1/wods/${WOD_PUBLISHED}/duplicate`, admin)); // 403
  });
  it('quadro: Rx antes de escalada, tipos na ordem e cada grupo ordenado; aluno só vê WOD publicado e a própria linha', async () => {
    await call('POST', '/__test/reset');
    const { coach, student, admin } = await who();
    const board = await call('GET', `/v1/wods/${WOD_PUBLISHED}/board`, coach);
    expect(board.status).toBe(200);
    expectContract('GET', '/v1/wods/{wodId}/board', board);
    expect(board.body.groups.map((g: { scale: string; resultKind: string }) => `${g.scale}:${g.resultKind}`)).toEqual(['rx:time', 'scaled:time']);
    expect(board.body.groups[0].entries.map((e: { timeMs: number; position: number; athleteName: string }) => [e.position, e.timeMs, e.athleteName])).toEqual([[1, 60000, 'Carlos Exemplo'], [2, 75000, 'Aluno Um Exemplo'], [3, 90000, 'Bruna Exemplo']]);
    expect(board.body.groups[0].entries.every((e: { isMe: boolean }) => !e.isMe)).toBe(true);
    const mineOnly = await call('GET', `/v1/wods/${WOD_PUBLISHED}/board`, student);
    expect(mineOnly.body.groups).toEqual([]);
    expectContract('GET', '/v1/wods/{wodId}/board', mineOnly);
    expectContract('GET', '/v1/wods/{wodId}/board', await call('GET', `/v1/wods/${WOD_DRAFT}/board`, student)); // 404
    expect((await call('GET', `/v1/wods/${WOD_DRAFT}/board`, coach)).body.groups).toEqual([]);
    expectContract('GET', '/v1/wods/{wodId}/board', await call('GET', `/v1/wods/${crypto.randomUUID()}/board`, coach)); // 404
    expectContract('GET', '/v1/wods/{wodId}/board', await call('GET', '/v1/wods/x/board', coach)); // 400
    expectContract('GET', '/v1/wods/{wodId}/board', await call('GET', `/v1/wods/${WOD_PUBLISHED}/board`, admin)); // 403
    expectContract('GET', '/v1/wods/{wodId}/board', await call('GET', `/v1/wods/${WOD_PUBLISHED}/board`)); // 401
  });
});
