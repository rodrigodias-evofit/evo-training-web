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
  if (schema.enum && !schema.enum.includes(value) && !(value === null && types.includes('null'))) out.push(`${at}: fora do enum`); // `null` vale quando o tipo o admite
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

describe('servidor falso: autorizações, ficha, marcas, lesões e chaves (HIST-ET-010 e 011)', () => {
  const D1 = '0190a000-0000-7000-8000-0000000000d1';
  const D2 = '0190a000-0000-7000-8000-0000000000d2';
  const D3 = '0190a000-0000-7000-8000-0000000000d3';
  const SQUAT = '0190a000-0000-7000-8000-00000000f001';
  const GYM = '0190a000-0000-7000-8000-00000000f003';
  const OLD = '0190a000-0000-7000-8000-00000000f021';
  const day = (back = 0) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(Date.now() - back * 86_400_000));

  it('resumo do aluno traz as seis autorizações em ordem fixa, só com kind, state e stale', async () => {
    await call('POST', '/__test/reset');
    const coach = await login('aluno@exemplo.test');
    const r = await call('GET', `/v1/athletes/${D2}`, coach);
    expect(r.body.consents.map((c: { kind: string }) => c.kind)).toEqual(['health', 'health_diary', 'meal_ai', 'album', 'album_coach', 'bodyfat']);
    expectContract('GET', '/v1/athletes/{athleteId}', r);
    const stale = await call('GET', `/v1/athletes/${D1}`, await login('admin@exemplo.test'));
    expect(stale.body.consents[0]).toEqual({ kind: 'health', state: 'granted', stale: true });
    await call('POST', '/__test/consent', undefined, { athleteId: D2, kind: 'health', state: 'revoked' });
    expect((await call('GET', `/v1/athletes/${D2}`, coach)).body.consents[0].state).toBe('revoked');
  });
  it('chaves gerais e catálogo', async () => {
    await call('POST', '/__test/reset');
    const coach = await login('aluno@exemplo.test');
    const f = await call('GET', '/v1/features', coach);
    expect(f.body).toEqual({ realPhotoAi: false, bodyFatEstimate: false });
    expectContract('GET', '/v1/features', f);
    expectContract('GET', '/v1/features', await call('GET', '/v1/features'));
    const meta = await call('GET', '/v1/catalog/meta', coach);
    expect(meta.body.equipment).toHaveLength(17);
    expectContract('GET', '/v1/catalog/meta', meta);
    const found = await call('GET', '/v1/catalog/exercises?kind=strength&q=agachamento%20costas', coach);
    expect(found.body.items.map((e: { id: string }) => e.id)).toEqual([SQUAT]);
    expectContract('GET', '/v1/catalog/exercises', found);
    expectContract('GET', '/v1/catalog/exercises', await call('GET', '/v1/catalog/exercises?kind=nada', coach)); // 400
  });
  it('ficha: leitura vazia, gravação, equipamento trocado, 400, 422, 403 e 404', async () => {
    await call('POST', '/__test/reset');
    const coach = await login('aluno@exemplo.test');
    const admin = await login('admin@exemplo.test');
    const empty = await call('GET', `/v1/athletes/${D2}/profile`, coach);
    expect(empty.body).toMatchObject({ complete: false, bodyweightOnly: true, missing: ['goal', 'level', 'daysPerWeek', 'minutesPerSession'], showOnBoard: false });
    expectContract('GET', '/v1/athletes/{athleteId}/profile', empty);
    const put = (token: string | undefined, id: string, b: unknown) => call('PUT', `/v1/athletes/${id}/profile`, token, b);
    const ok = await put(coach, D2, { goal: 'strength', level: null, daysPerWeek: 3, minutesPerSession: 60, equipment: ['barbell', 'dumbbell'] });
    expect(ok.body).toMatchObject({ complete: false, missing: ['level'], equipment: ['barbell', 'dumbbell'], bodyweightOnly: false });
    expectContract('PUT', '/v1/athletes/{athleteId}/profile', ok);
    expect((await put(coach, D2, { goal: 'strength', level: 'beginner', daysPerWeek: 3, minutesPerSession: 60, equipment: ['band'] })).body.equipment).toEqual(['band']);
    expectContract('PUT', '/v1/athletes/{athleteId}/profile', await put(coach, D2, { goal: 'x', level: null, daysPerWeek: 3, minutesPerSession: 60, equipment: [] })); // 400
    expectContract('PUT', '/v1/athletes/{athleteId}/profile', await put(coach, D2, { goal: null, level: null, daysPerWeek: 8, minutesPerSession: 60, equipment: [] })); // 400
    expectContract('PUT', '/v1/athletes/{athleteId}/profile', await put(coach, D2, { goal: null, level: null, daysPerWeek: null, minutesPerSession: null, equipment: ['nao_existe'] })); // 422
    expectContract('PUT', '/v1/athletes/{athleteId}/profile', await put(admin, D2, { goal: null, level: null, daysPerWeek: null, minutesPerSession: null, equipment: [] })); // 403
    expectContract('GET', '/v1/athletes/{athleteId}/profile', await call('GET', `/v1/athletes/${D2}/profile`, admin)); // administrador lê
    expectContract('GET', '/v1/athletes/{athleteId}/profile', await call('GET', `/v1/athletes/${D1}/profile`, coach)); // 403 sem vínculo
    expectContract('GET', '/v1/athletes/{athleteId}/profile', await call('GET', '/v1/athletes/abc/profile', coach)); // 404
    expectContract('GET', '/v1/athletes/{athleteId}/profile', await call('GET', `/v1/athletes/${D2}/profile`));
  });
  it('marcas: grava, corrige no mesmo dia, confirma valor incomum, recusa exercício e data', async () => {
    await call('POST', '/__test/reset');
    const coach = await login('aluno@exemplo.test');
    const url = (ex: string, id = D2) => `/v1/athletes/${id}/marks/${ex}`;
    const mark = (kg: number, on: string, extra: object = {}) => ({ oneRmKg: kg, measuredOn: on, source: 'tested', ...extra });
    const first = await call('PUT', url(SQUAT), coach, mark(100, day(1)));
    expect(first.body).toMatchObject({ oneRmKg: 100, exerciseNamePt: 'Agachamento costas' });
    expectContract('PUT', '/v1/athletes/{athleteId}/marks/{exerciseId}', first);
    expect((await call('PUT', url(SQUAT), coach, mark(130, day()))).status).toBe(200); // 130,00 passa
    const unusual = await call('PUT', url(SQUAT), coach, mark(130.01, day(0)));
    expect(unusual.status).toBe(409);
    expect(unusual.body.error.details).toEqual([{ oneRmKg: 130.01, previousKg: 100 }]);
    expectContract('PUT', '/v1/athletes/{athleteId}/marks/{exerciseId}', unusual);
    expect((await call('PUT', url(SQUAT), coach, mark(130.01, day(0), { confirmUnusual: true }))).status).toBe(200);
    expect((await call('PUT', url(SQUAT), coach, mark(300, day(0), { confirmUnusual: true }))).status).toBe(200);
    expect((await call('PUT', url(SQUAT), coach, mark(300.01, day(0)))).status).toBe(409);
    const list = await call('GET', `/v1/athletes/${D2}/marks`, coach);
    expect(list.body.marks).toHaveLength(1);
    expectContract('GET', '/v1/athletes/{athleteId}/marks', list);
    for (const [ex, reason] of [[GYM, 'not_strength'], [OLD, 'archived'], [crypto.randomUUID(), 'not_found']] as const) {
      const r = await call('PUT', url(ex), coach, mark(50, day()));
      expect(r.body.error.details).toEqual([{ reason }]);
      expectContract('PUT', '/v1/athletes/{athleteId}/marks/{exerciseId}', r);
    }
    expectContract('PUT', '/v1/athletes/{athleteId}/marks/{exerciseId}', await call('PUT', url(SQUAT), coach, mark(80, '2999-01-01'))); // 422
    expectContract('PUT', '/v1/athletes/{athleteId}/marks/{exerciseId}', await call('PUT', url(SQUAT), coach, mark(80.555, day()))); // 400
    expectContract('PUT', '/v1/athletes/{athleteId}/marks/{exerciseId}', await call('PUT', url(SQUAT), coach, mark(1000, day()))); // 400
    expectContract('PUT', '/v1/athletes/{athleteId}/marks/{exerciseId}', await call('PUT', url('x'), coach, mark(80, day()))); // 400
    expectContract('PUT', '/v1/athletes/{athleteId}/marks/{exerciseId}', await call('PUT', url(SQUAT), await login('admin@exemplo.test'), mark(80, day()))); // 403
    expectContract('GET', '/v1/athletes/{athleteId}/marks', await call('GET', `/v1/athletes/${D2}/marks`, await login('admin@exemplo.test'))); // 403
  });
  it('lesões: autorização, administrador, criação, conflito, encerramento e revogação com a tela aberta', async () => {
    await call('POST', '/__test/reset');
    const coach = await login('aluno@exemplo.test');
    const admin = await login('admin@exemplo.test');
    const base = `/v1/athletes/${D2}/injuries`;
    const empty = await call('GET', base, coach);
    expect(empty.body).toEqual({ injuries: [], hiddenByConsent: false });
    expectContract('GET', '/v1/athletes/{athleteId}/injuries', empty);
    const created = await call('POST', base, coach, { region: 'knee', patternCode: 'squat', note: 'nota de teste', startedOn: day(1) });
    expect(created.status).toBe(201);
    expectContract('POST', '/v1/athletes/{athleteId}/injuries', created);
    expectContract('POST', '/v1/athletes/{athleteId}/injuries', await call('POST', base, coach, { region: 'knee', patternCode: 'squat', startedOn: day() })); // 409
    expectContract('POST', '/v1/athletes/{athleteId}/injuries', await call('POST', base, coach, { startedOn: day() })); // 400
    expectContract('POST', '/v1/athletes/{athleteId}/injuries', await call('POST', base, coach, { region: 'hip', startedOn: '2999-01-01' })); // 422
    expectContract('POST', '/v1/athletes/{athleteId}/injuries', await call('POST', base, coach, { region: 'hip', patternCode: 'nao_existe', startedOn: day() })); // 422
    const asAdmin = await call('GET', base, admin);
    expect(asAdmin.body.error.code).toBe('FORBIDDEN');
    expectContract('GET', '/v1/athletes/{athleteId}/injuries', asAdmin);
    expectContract('GET', '/v1/athletes/{athleteId}/injuries', await call('GET', `/v1/athletes/${D1}/injuries`, coach)); // 403 sem vínculo
    const closed = await call('PATCH', `${base}/${created.body.id}`, coach, { status: 'closed' });
    expect(closed.body.status).toBe('closed');
    expect(typeof closed.body.closedOn).toBe('string');
    expectContract('PATCH', '/v1/athletes/{athleteId}/injuries/{injuryId}', closed);
    expectContract('PATCH', '/v1/athletes/{athleteId}/injuries/{injuryId}', await call('PATCH', `${base}/${created.body.id}`, coach, { status: 'closed' })); // 422
    expectContract('PATCH', '/v1/athletes/{athleteId}/injuries/{injuryId}', await call('PATCH', `${base}/${crypto.randomUUID()}`, coach, { status: 'closed' })); // 404
    expectContract('PATCH', '/v1/athletes/{athleteId}/injuries/{injuryId}', await call('PATCH', `${base}/x`, coach, { status: 'closed' })); // 400
    await call('POST', '/__test/consent', undefined, { athleteId: D2, kind: 'health', state: 'revoked' });
    const get = await call('GET', base, coach);
    const post = await call('POST', base, coach, { region: 'hip', startedOn: day() });
    for (const r of [get, post]) {
      expect(r.status).toBe(403);
      expect(r.body.error).toMatchObject({ code: 'CONSENT_REQUIRED', details: [{ kinds: ['health'] }] });
    }
    expectContract('GET', '/v1/athletes/{athleteId}/injuries', get);
    expectContract('POST', '/v1/athletes/{athleteId}/injuries', post);
    const never = await call('GET', `/v1/athletes/${D3}/injuries`, coach); // revogada desde o início: o corpo não diz se há lesão
    expect(never.body.error.code).toBe('CONSENT_REQUIRED');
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

  it('PDF do WOD (rotas 81 e 82, HIST-ET-022): meta=1 sempre 200; pedir exige chave e WOD publicado; o arquivo sai com o nome', async () => {
    await call('POST', '/__test/reset');
    const { coach, admin } = await who();
    const route = '/v1/wods/{wodId}/pdf';
    const meta = () => call('GET', `/v1/wods/${WOD_PUBLISHED}/pdf?meta=1`, coach);
    const none = await meta();
    expectContract('GET', route, none);
    expect(none.body).toMatchObject({ status: 'none', artifactId: null });
    expectContract('GET', route, await call('GET', `/v1/wods/${WOD_PUBLISHED}/pdf`, coach)); // 409 PDF_NOT_READY
    expectContract('POST', route, await call('POST', `/v1/wods/${WOD_PUBLISHED}/pdf`, coach, {})); // 422 sem chave
    const draft = await call('POST', `/v1/wods/${WOD_DRAFT}/pdf`, coach, {}, { 'idempotency-key': key() });
    expect(draft.body.error.code).toBe('CONFLICT');
    expectContract('POST', route, draft);
    const asked = await call('POST', `/v1/wods/${WOD_PUBLISHED}/pdf`, coach, {}, { 'idempotency-key': key() });
    expect(asked.status).toBe(202);
    expectContract('POST', route, asked);
    expect((await meta()).body.status).toBe('pending');
    const ready = await meta();
    expectContract('GET', route, ready);
    expect(ready.body).toMatchObject({ status: 'ready', fileName: 'WOD_Treino_de_sexta.pdf', pages: 1 });
    const file = await fetch(`${base}/v1/wods/${WOD_PUBLISHED}/pdf`, { headers: { authorization: `Bearer ${coach}` } });
    expect(file.headers.get('content-type')).toBe('application/pdf');
    expect(file.headers.get('content-disposition')).toBe('attachment; filename="WOD_Treino_de_sexta.pdf"');
    expectContract('GET', route, await call('GET', `/v1/wods/${WOD_DRAFT}/pdf?meta=1`, coach)); // 404
    expectContract('GET', route, await call('GET', `/v1/wods/${WOD_PUBLISHED}/pdf?meta=1`, admin)); // 403
    expectContract('GET', route, await call('GET', `/v1/wods/${WOD_PUBLISHED}/pdf?meta=1`)); // 401
  });
});

// ---- semana: rotas 47 a 49 e 55 a 58, e a 50 mínima (HIST-ET-013 e 015) ----
describe('servidor falso: semana (rotas 47 a 58)', () => {
  const OK = '0190a000-0000-7000-8000-0000000000d2'; // autorização de saúde vigente
  const BOX = '0190a000-0000-7000-8000-0000000000d3'; // sem autorização de saúde vigente
  const OTHER = '0190a000-0000-7000-8000-0000000000d1'; // aluno de outro treinador
  const V = (n: number) => `0190a000-0000-7000-8000-0000000b0${String(n).padStart(3, '0')}`;
  const body = { startDate: '2027-03-01', intent: 'progredir', startedFrom: 'empty' };
  const idem = (key = UUID_K()) => ({ 'idempotency-key': key });
  const complete = (athleteId: string) => call('POST', '/__test/profile', undefined, { athleteId, patch: { goal: 'strength', level: 'beginner', daysPerWeek: 3, minutesPerSession: 60 } });
  const versionContract = (b: unknown) => {
    expect(violations(spec.components.schemas.WeekVersionDto!, b)).toEqual([]);
    const g = (b as { generation: unknown }).generation;
    if (g) expect(violations(spec.components.schemas.WeekGeneration!, g)).toEqual([]);
  };

  it('rota 47: opções de intenção, com a caixa de restrições só para quem não tem a autorização de saúde', async () => {
    await call('POST', '/__test/reset');
    const coach = await login('aluno@exemplo.test');
    await complete(OK);
    const ok = await call('GET', `/v1/athletes/${OK}/weeks/intent-options?startDate=2026-12-28`, coach);
    expect(ok.status).toBe(200);
    expectContract('GET', '/v1/athletes/{athleteId}/weeks/intent-options', ok);
    expect(ok.body.options).toHaveLength(7);
    expect(ok.body.restrictionConfirmRequired).toBe(false);
    expect(ok.body.previousPublished).toMatchObject({ startDate: '2026-12-07' });
    expect(ok.body.options.find((o: { intent: string }) => o.intent === 'pico')).toMatchObject({ allowed: false, disabledCode: 'NO_ONE_RM_FOR_PEAK' });
    const box = await call('GET', `/v1/athletes/${BOX}/weeks/intent-options`, coach);
    expectContract('GET', '/v1/athletes/{athleteId}/weeks/intent-options', box);
    expect(box.body.restrictionConfirmRequired).toBe(true);
    expect(box.body.profileMissing).toEqual(['goal', 'level', 'daysPerWeek', 'minutesPerSession']);
    expect(JSON.stringify(box.body)).not.toMatch(/lesão|lesao/i);
    for (const [path, who] of [[`/v1/athletes/${OTHER}/weeks/intent-options`, coach], [`/v1/athletes/${crypto.randomUUID()}/weeks/intent-options`, coach]] as const) expectContract('GET', '/v1/athletes/{athleteId}/weeks/intent-options', await call('GET', path, who));
    expectContract('GET', '/v1/athletes/{athleteId}/weeks/intent-options', await call('GET', `/v1/athletes/${OK}/weeks/intent-options?startDate=ontem`, coach)); // 400
    expectContract('GET', '/v1/athletes/{athleteId}/weeks/intent-options', await call('GET', `/v1/athletes/${OK}/weeks/intent-options`, await login('admin@exemplo.test'))); // 403
    expectContract('GET', '/v1/athletes/{athleteId}/weeks/intent-options', await call('GET', `/v1/athletes/${OK}/weeks/intent-options`)); // 401
  });

  it('rota 48: cria uma só vez por chave, recusa na ordem do contrato e nenhuma recusa fala de lesão', async () => {
    await call('POST', '/__test/reset');
    const coach = await login('aluno@exemplo.test');
    await complete(OK);
    const key = UUID_K();
    const first = await call('POST', `/v1/athletes/${OK}/weeks`, coach, body, idem(key));
    expect(first.status).toBe(202);
    expectContract('POST', '/v1/athletes/{athleteId}/weeks', first);
    expect(first.body.aiRequestId).toBeNull();
    const again = await call('POST', `/v1/athletes/${OK}/weeks`, coach, body, idem(key));
    expect(again.body).toEqual(first.body);
    expect((await call('GET', '/__test/weeks-state')).body.weeks).toBe(7);
    expectContract('POST', '/v1/athletes/{athleteId}/weeks', await call('POST', `/v1/athletes/${OK}/weeks`, coach, { ...body, intent: 'segurar' }, idem(key))); // 422 chave reaproveitada
    expectContract('POST', '/v1/athletes/{athleteId}/weeks', await call('POST', `/v1/athletes/${OK}/weeks`, coach, body)); // 422 sem chave
    expectContract('POST', '/v1/athletes/{athleteId}/weeks', await call('POST', `/v1/athletes/${OK}/weeks`, coach, { ...body, extra: 1 }, idem())); // 400
    const overlap = await call('POST', `/v1/athletes/${OK}/weeks`, coach, { ...body, startDate: '2027-03-06' }, idem());
    expect(overlap.body.error).toMatchObject({ code: 'WEEK_OVERLAP', details: [{ startDate: '2027-03-01' }] });
    expectContract('POST', '/v1/athletes/{athleteId}/weeks', overlap);
    const pico = await call('POST', `/v1/athletes/${OK}/weeks`, coach, { ...body, startDate: '2027-04-05', intent: 'pico' }, idem());
    expect(pico.body.error.code).toBe('WEEK_RULE_VIOLATION');
    expectContract('POST', '/v1/athletes/{athleteId}/weeks', pico);
    const none = await call('POST', `/v1/athletes/${OK}/weeks`, coach, { ...body, startDate: '2020-01-06', startedFrom: 'previous' }, idem());
    expect(none.body.error).toMatchObject({ code: 'VALIDATION_FAILED', details: [{ field: 'startedFrom' }] });
    expectContract('POST', '/v1/athletes/{athleteId}/weeks', none);
    const incomplete = await call('POST', `/v1/athletes/${BOX}/weeks`, coach, body, idem());
    expect(incomplete.body.error.code).toBe('PROFILE_INCOMPLETE');
    expectContract('POST', '/v1/athletes/{athleteId}/weeks', incomplete);
    await complete(BOX);
    const need = await call('POST', `/v1/athletes/${BOX}/weeks`, coach, { ...body, startDate: '2027-06-07' }, idem());
    expect(need.body.error).toMatchObject({ code: 'RESTRICTION_CONFIRM_REQUIRED', details: [] });
    expectContract('POST', '/v1/athletes/{athleteId}/weeks', need);
    const box = await call('POST', `/v1/athletes/${BOX}/weeks`, coach, { ...body, startDate: '2027-06-07', restrictionConfirmed: true }, idem());
    expect(box.status).toBe(202);
    expect((await call('GET', `/v1/week-versions/${box.body.versionId}`, coach)).body.restrictionConfirmedAt).not.toBeNull();
    await call('POST', '/__test/weeks-ai-error', undefined, { code: 'AI_BUDGET_EXCEEDED' });
    const budget = await call('POST', `/v1/athletes/${OK}/weeks`, coach, { ...body, startDate: '2027-07-05', startedFrom: 'ai' }, idem());
    expect(budget.status).toBe(402);
    expectContract('POST', '/v1/athletes/{athleteId}/weeks', budget);
    await call('POST', '/__test/weeks-ai-error', undefined, { code: 'AI_USER_LIMIT' });
    expectContract('POST', '/v1/athletes/{athleteId}/weeks', await call('POST', `/v1/athletes/${OK}/weeks`, coach, { ...body, startDate: '2027-07-05', startedFrom: 'ai' }, idem())); // 429
    expectContract('POST', '/v1/athletes/{athleteId}/weeks', await call('POST', `/v1/athletes/${OTHER}/weeks`, coach, body, idem())); // 404
    expectContract('POST', '/v1/athletes/{athleteId}/weeks', await call('POST', `/v1/athletes/${OK}/weeks`, await login('admin@exemplo.test'), body, idem())); // 403
    expectContract('POST', '/v1/athletes/{athleteId}/weeks', await call('POST', `/v1/athletes/${OK}/weeks`, undefined, body, idem())); // 401
  });

  it('rota 50: a IA avança a cada leitura e termina como pedido; a falha traz o código', async () => {
    await call('POST', '/__test/reset');
    const coach = await login('aluno@exemplo.test');
    await complete(OK);
    const made = await call('POST', `/v1/athletes/${OK}/weeks`, coach, { ...body, startedFrom: 'ai' }, idem());
    expect(made.body.aiRequestId).not.toBeNull();
    const seen: string[] = [];
    for (let i = 0; i < 3; i += 1) {
      const r = await call('GET', `/v1/week-versions/${made.body.versionId}`, coach);
      expect(r.status).toBe(200);
      versionContract(r.body);
      seen.push(r.body.generation.status);
    }
    expect(seen).toEqual(['running', 'succeeded', 'succeeded']);
    await call('POST', '/__test/weeks-generation', undefined, { mode: 'fail', afterPolls: 1 });
    const bad = await call('POST', `/v1/athletes/${OK}/weeks`, coach, { ...body, startDate: '2027-05-03', startedFrom: 'ai' }, idem());
    const failed = await call('GET', `/v1/week-versions/${bad.body.versionId}`, coach);
    versionContract(failed.body);
    expect(failed.body.generation).toMatchObject({ status: 'failed', failureCode: 'AI_INVALID_OUTPUT' });
    for (const who of [await login('aluno-app@exemplo.test'), await login('admin@exemplo.test')]) expect((await call('GET', `/v1/week-versions/${V(3)}`, who)).status).toBe(403);
    expect((await call('GET', `/v1/week-versions/${crypto.randomUUID()}`, coach)).status).toBe(404);
    expect((await call('GET', '/v1/week-versions/x', coach)).status).toBe(400);
    expect((await call('GET', `/v1/week-versions/${V(3)}`)).status).toBe(401);
  });

  it('rota 49: lista da mais recente para a mais antiga, com a versão em edição e cursor', async () => {
    await call('POST', '/__test/reset');
    const coach = await login('aluno@exemplo.test');
    const all = await call('GET', `/v1/athletes/${OK}/weeks`, coach);
    expectContract('GET', '/v1/athletes/{athleteId}/weeks', all);
    expect(all.body.items.map((i: { startDate: string }) => i.startDate)).toEqual(['2026-12-21', '2026-12-07', '2026-11-30']);
    expect(all.body.items[0]).toMatchObject({ state: 'draft', hasOpenDraft: true, openVersionId: V(3) });
    expect(all.body.items[1]).toMatchObject({ state: 'published', hasOpenDraft: false, openVersionId: null });
    const p1 = await call('GET', `/v1/athletes/${OK}/weeks?limit=2`, coach);
    const p2 = await call('GET', `/v1/athletes/${OK}/weeks?limit=2&cursor=${p1.body.nextCursor}`, coach);
    expectContract('GET', '/v1/athletes/{athleteId}/weeks', p2);
    expect(p2.body.items).toHaveLength(1);
    for (const bad of ['limit=0', 'cursor=lixo', 'from=ontem']) expectContract('GET', '/v1/athletes/{athleteId}/weeks', await call('GET', `/v1/athletes/${OK}/weeks?${bad}`, coach));
    expectContract('GET', '/v1/athletes/{athleteId}/weeks', await call('GET', `/v1/athletes/${OK}/weeks?from=2027-01-02&to=2027-01-01`, coach)); // 422
    expectContract('GET', '/v1/athletes/{athleteId}/weeks', await call('GET', `/v1/athletes/${OTHER}/weeks`, coach)); // 404
    expectContract('GET', '/v1/athletes/{athleteId}/weeks', await call('GET', `/v1/athletes/${OK}/weeks`, await login('admin@exemplo.test'))); // 403
  });

  it('rotas 55 e 58: enviar e apagar só valem para rascunho', async () => {
    await call('POST', '/__test/reset');
    const coach = await login('aluno@exemplo.test');
    const sent = await call('POST', `/v1/week-versions/${V(3)}/submit`, coach, {});
    expect(sent.body.state).toBe('in_review');
    versionContract(sent.body);
    expectContract('POST', '/v1/week-versions/{versionId}/submit', sent);
    expectContract('POST', '/v1/week-versions/{versionId}/submit', await call('POST', `/v1/week-versions/${V(3)}/submit`, coach, {})); // 409
    expectContract('POST', '/v1/week-versions/{versionId}/submit', await call('POST', `/v1/week-versions/${V(2)}/submit`, await login('admin@exemplo.test'), {})); // 403
    const gone = await call('DELETE', `/v1/week-versions/${V(4)}`, coach);
    expect(gone.status).toBe(204);
    expectContract('DELETE', '/v1/week-versions/{versionId}', gone);
    expect((await call('GET', `/v1/week-versions/${V(4)}`, coach)).status).toBe(404);
    expectContract('DELETE', '/v1/week-versions/{versionId}', await call('DELETE', `/v1/week-versions/${V(2)}`, coach)); // 409
    expectContract('DELETE', '/v1/week-versions/{versionId}', await call('DELETE', `/v1/week-versions/${V(4)}`, coach)); // 404
  });

  it('rota 56: recusa na ordem do contrato, publica, arquiva a anterior e repete a resposta para a mesma chave', async () => {
    await call('POST', '/__test/reset');
    const coach = await login('aluno@exemplo.test');
    const approve = (id: string, b: unknown, key = UUID_K(), who = coach) => call('POST', `/v1/week-versions/${id}/approve`, who, b, idem(key));
    const rule = await approve(V(5), { confirmedWarnings: [], restrictionConfirmed: true });
    expect(rule.body.error).toMatchObject({ code: 'WEEK_RULE_VIOLATION', details: [{ violations: [{ rule: 'R05' }] }] });
    expectContract('POST', '/v1/week-versions/{versionId}/approve', rule);
    const pending = await approve(V(6), { confirmedWarnings: [], restrictionConfirmed: true });
    expect(pending.body.error.code).toBe('WEEK_PENDING_CHANGES');
    expectContract('POST', '/v1/week-versions/{versionId}/approve', pending);
    const box = await approve(V(4), { confirmedWarnings: ['W01', 'W05'] });
    expect(box.body.error.code).toBe('RESTRICTION_CONFIRM_REQUIRED');
    expectContract('POST', '/v1/week-versions/{versionId}/approve', box);
    const warn = await approve(V(4), { confirmedWarnings: ['W01'], restrictionConfirmed: true });
    expect(warn.body.error).toMatchObject({ code: 'WARNING_NOT_CONFIRMED', details: [{ codes: ['W05'] }] });
    expectContract('POST', '/v1/week-versions/{versionId}/approve', warn);
    for (const bad of [{ confirmedWarnings: ['W99'] }, { confirmedWarnings: ['W01', 'W01'] }, { confirmedWarnings: [], extra: true }, {}]) expectContract('POST', '/v1/week-versions/{versionId}/approve', await approve(V(4), bad)); // 400
    const key = UUID_K();
    const done = await approve(V(4), { confirmedWarnings: ['W01', 'W05'], restrictionConfirmed: true }, key);
    expect(done.status).toBe(200);
    expectContract('POST', '/v1/week-versions/{versionId}/approve', done);
    expect(done.body).toMatchObject({ state: 'published', approvedByName: 'Aluno Exemplo', warningsAck: ['W01', 'W05'], pdfStatus: 'none' });
    expect((await approve(V(4), { confirmedWarnings: ['W01', 'W05'], restrictionConfirmed: true }, key)).body).toEqual(done.body);
    expectContract('POST', '/v1/week-versions/{versionId}/approve', await approve(V(4), { confirmedWarnings: [] })); // 409 já publicada
    const clean = await approve(V(3), { confirmedWarnings: [] });
    expect(clean.status).toBe(200);
    const list = await call('GET', `/v1/athletes/${OK}/weeks`, coach);
    expect(list.body.items[0]).toMatchObject({ state: 'published', hasOpenDraft: false });
    expectContract('POST', '/v1/week-versions/{versionId}/approve', await approve(V(3), { confirmedWarnings: [] }, UUID_K(), await login('admin@exemplo.test'))); // 403
    expectContract('POST', '/v1/week-versions/{versionId}/approve', await approve(crypto.randomUUID(), { confirmedWarnings: [] })); // 404
    expectContract('POST', '/v1/week-versions/{versionId}/approve', await call('POST', `/v1/week-versions/${V(3)}/approve`, coach, { confirmedWarnings: [] })); // 422 sem chave
  });

  it('rota 57: copia a publicada em rascunho, uma só vez, e recusa o que não é publicado', async () => {
    await call('POST', '/__test/reset');
    const coach = await login('aluno@exemplo.test');
    const make = (id: string, key = UUID_K()) => call('POST', `/v1/week-versions/${id}/new-version`, coach, {}, idem(key));
    const key = UUID_K();
    const made = await make(V(2), key);
    expect(made.status).toBe(201);
    expectContract('POST', '/v1/week-versions/{versionId}/new-version', made);
    expect(made.body).toMatchObject({ versionNo: 2, revision: 1, state: 'draft' });
    expect((await make(V(2), key)).body).toEqual(made.body);
    const open = await make(V(2));
    expect(open.body.error).toMatchObject({ code: 'WEEK_OPEN_VERSION_EXISTS', details: [{ versionId: made.body.versionId, state: 'draft' }] });
    expectContract('POST', '/v1/week-versions/{versionId}/new-version', open);
    expectContract('POST', '/v1/week-versions/{versionId}/new-version', await make(V(3))); // 409 rascunho
    expectContract('POST', '/v1/week-versions/{versionId}/new-version', await call('POST', `/v1/week-versions/${V(2)}/new-version`, coach, { x: 1 }, idem())); // 400
    expectContract('POST', '/v1/week-versions/{versionId}/new-version', await call('POST', `/v1/week-versions/${V(2)}/new-version`, await login('admin@exemplo.test'), {}, idem())); // 403
  });

  it('rotas 52 e 53 provisórias: validação e diferença no formato do contrato', async () => {
    await call('POST', '/__test/reset');
    const coach = await login('aluno@exemplo.test');
    for (const [id, errors, warnings, pending, restriction] of [[V(3), 0, 0, 0, false], [V(4), 0, 2, 0, true], [V(5), 1, 0, 0, true], [V(6), 2, 0, 2, true]] as const) {
      const r = await call('POST', `/v1/week-versions/${id}/validate`, coach, {});
      expectContract('POST', '/v1/week-versions/{versionId}/validate', r);
      expect([r.body.errors.length, r.body.warnings.length, r.body.pendingChangeCount, r.body.restrictionConfirmRequired]).toEqual([errors, warnings, pending, id === V(3) ? false : restriction]);
      const d = await call('GET', `/v1/week-versions/${id}/diff`, coach);
      expectContract('GET', '/v1/week-versions/{versionId}/diff', d);
    }
  });
});

// ---- revisão da semana (HIST-ET-014): rotas 50 a 54 ----
describe('servidor falso: revisão da semana (rotas 50 a 54)', () => {
  const V = '0190a000-0000-7000-8000-0000000e0001';
  const PUBLISHED = '0190a000-0000-7000-8000-0000000e0002';
  const GENERATING = '0190a000-0000-7000-8000-0000000e0003';
  const R = '/v1/week-versions/{versionId}';
  type Tree = { days: Record<string, unknown>[]; revision: number };
  const read = async (coach: string, id = V) => (await call('GET', `/v1/week-versions/${id}`, coach)).body as Tree & { days: { blocks: { items: Record<string, unknown>[] }[] }[] };
  /** Devolve a árvore lida como corpo do PUT (id e changeKeep dos itens que já existem). */
  const asBody = (v: Awaited<ReturnType<typeof read>>) => ({
    days: v.days.map((d) => ({
      dayIndex: d.dayIndex, title: d.title, parts: d.parts,
      blocks: (d.blocks as unknown as { part: number; kind: string; title: string | null; format: string | null; formatParams: object; description: string | null; items: Record<string, unknown>[] }[]).map((b) => ({
        part: b.part, kind: b.kind, title: b.title, format: b.format, formatParams: b.formatParams, description: b.description,
        items: b.items.map((i) => ({ id: i.id, exerciseId: i.exerciseId, sets: i.sets, reps: i.reps, perSide: i.perSide, durationSec: i.durationSec, distanceM: i.distanceM, calories: i.calories, loadKind: i.loadKind, loadValue: i.loadValue, rpe: i.rpe, note: i.note, changeKeep: true })),
      })),
    })),
  });
  const put = (coach: string, body: unknown, rev: string | undefined, id = V, key?: string) =>
    call('PUT', `/v1/week-versions/${id}/content`, coach, body, { ...(rev ? { 'if-match': rev } : {}), ...(key ? { 'idempotency-key': key } : {}) });

  it('leitura (50): árvore completa; versão publicada e desconhecida; aluno não entra', async () => {
    await call('POST', '/__test/reset');
    const coach = await login('aluno@exemplo.test');
    const ok = await call('GET', `/v1/week-versions/${V}`, coach);
    expect(ok.status).toBe(200);
    expectContract('GET', R, ok);
    expect(ok.body.pendingChangeCount).toBe(2);
    expect((await call('GET', `/v1/week-versions/${PUBLISHED}`, coach)).body.state).toBe('published');
    expect((await call('GET', `/v1/week-versions/${GENERATING}`, coach)).body.generation.status).toBe('running');
    expectContract('GET', R, await call('GET', `/v1/week-versions/${crypto.randomUUID()}`, coach)); // 404
    expectContract('GET', R, await call('GET', '/v1/week-versions/x', coach)); // 400
    expectContract('GET', R, await call('GET', `/v1/week-versions/${V}`, await login('aluno-app@exemplo.test'))); // 403
  });
  it('validação (52): cada tipo de violação e de aviso, com título e saída; com corpo não grava', async () => {
    await call('POST', '/__test/reset');
    const coach = await login('aluno@exemplo.test');
    const v = await call('POST', `/v1/week-versions/${V}/validate`, coach);
    expect(v.status).toBe(200);
    expectContract('POST', '/v1/week-versions/{versionId}/validate', v);
    const rules = [...v.body.errors, ...v.body.warnings].map((x: { rule: string }) => x.rule);
    expect(rules).toEqual(expect.arrayContaining(['R07', 'W02', 'R12']));
    expect(v.body.errors.find((x: { rule: string }) => x.rule === 'R07').suggestion).toMatch(/Parte 1 e Parte 2/);
    expect(v.body.rowsPerDay).toContainEqual({ dayIndex: 2, part: 1, rows: 14, max: 13 });
    expect(v.body.ok).toBe(false);
    await call('POST', '/__test/week-inject-all');
    const all = await call('POST', `/v1/week-versions/${V}/validate`, coach);
    expectContract('POST', '/v1/week-versions/{versionId}/validate', all);
    const got = new Set([...all.body.errors, ...all.body.warnings].map((x: { rule: string }) => x.rule));
    for (const rule of ['R01', 'R02', 'R03', 'R04', 'R05', 'R06', 'R07', 'R08', 'R09', 'R10', 'R11', 'R12', 'W01', 'W02', 'W03', 'W04', 'W05']) if (rule !== 'R08' && rule !== 'R10') expect(got.has(rule), rule).toBe(true);
    await call('POST', '/__test/week-inject-all', undefined, {});
    const before = (await read(coach)).revision;
    const sent = asBody(await read(coach));
    sent.days[0]!.blocks[0]!.items = [];
    const withBody = await call('POST', `/v1/week-versions/${V}/validate`, coach, sent);
    expectContract('POST', '/v1/week-versions/{versionId}/validate', withBody);
    expect((await read(coach)).revision).toBe(before);
    expectContract('POST', '/v1/week-versions/{versionId}/validate', await call('POST', `/v1/week-versions/${V}/validate`, coach, { days: 'x' })); // 400
    expectContract('POST', '/v1/week-versions/{versionId}/validate', await call('POST', `/v1/week-versions/${crypto.randomUUID()}/validate`, coach)); // 404
  });
  it('gravação (51): troca a árvore, sobe a revisão, muda os ids e recusa formato, revisão e estado errados', async () => {
    await call('POST', '/__test/reset');
    const coach = await login('aluno@exemplo.test');
    const cur = await read(coach);
    const body = asBody(cur);
    expectContract('PUT', `${R}/content`, await put(coach, body, undefined)); // 428
    expectContract('PUT', `${R}/content`, await put(coach, body, '1')); // 409 conflito
    const conflict = await put(coach, body, '1');
    expect(conflict.body.error.code).toBe('REVISION_CONFLICT');
    expect(conflict.body.error.details[0].currentRevision).toBe(cur.revision);
    const bad = (mutate: (b: ReturnType<typeof asBody>) => void) => { const b = asBody(cur); mutate(b); return put(coach, b, String(cur.revision)); };
    for (const [name, r] of [
      ['kg', await bad((b) => { (b.days[0]!.blocks[1]!.items[0] as Record<string, unknown>).loadKind = 'kg'; })],
      ['parte 3', await bad((b) => { b.days[0]!.blocks[0]!.part = 3; })],
      ['bloco rest', await bad((b) => { b.days[0]!.blocks[0]!.kind = 'rest'; })],
      ['campo a mais', await bad((b) => { (b.days[0]!.blocks[1]!.items[0] as Record<string, unknown>).changeFrom = 1; })],
      ['dia repetido', await bad((b) => { b.days[1]!.dayIndex = 1; })],
    ] as const) {
      expect(r.status, name).toBe(400);
      expectContract('PUT', `${R}/content`, r);
    }
    const archived = await bad((b) => { (b.days[0]!.blocks[1]!.items[2] as Record<string, unknown>).exerciseId = '0190a000-0000-7000-8000-00000000f021'; });
    expect(archived.status).toBe(422);
    expect(archived.body.error.details).toEqual([{ exerciseId: '0190a000-0000-7000-8000-00000000f021' }]);
    expectContract('PUT', `${R}/content`, archived);
    expectContract('PUT', `${R}/content`, await put(coach, body, '1', PUBLISHED)); // 409 não editável
    expectContract('PUT', `${R}/content`, await put(coach, body, '1', GENERATING)); // 409 gerando
    expectContract('PUT', `${R}/content`, await put(coach, body, '1', crypto.randomUUID())); // 404
    const next = asBody(cur);
    (next.days[0]!.blocks[1]!.items[2] as Record<string, unknown>).sets = 4;
    next.days[0]!.blocks[1]!.items.push({ exerciseId: '0190a000-0000-7000-8000-00000000f003', sets: 2, reps: 8, perSide: false, durationSec: null, distanceM: null, calories: null, loadKind: 'none', loadValue: null, rpe: null, note: null, changeKeep: false } as never);
    const ok = await put(coach, next, String(cur.revision));
    expect(ok.status).toBe(200);
    expectContract('PUT', `${R}/content`, ok);
    expect(ok.body.revision).toBe(cur.revision + 1);
    expect(ok.body.version.revision).toBe(ok.body.revision);
    const ids = (t: typeof cur) => t.days.flatMap((d) => (d as unknown as { blocks: { items: { id: string }[] }[] }).blocks.flatMap((b) => b.items.map((i) => i.id)));
    expect(ids(ok.body.version).some((id) => ids(cur).includes(id))).toBe(false); // os ids mudam a cada gravação
    expect(ok.body.version.pendingChangeCount).toBe(2); // marca pendente mantida com changeKeep
    const key = crypto.randomUUID();
    const again = asBody(ok.body.version);
    const first = await put(coach, again, String(ok.body.revision), V, key);
    const replay = await put(coach, again, String(ok.body.revision), V, key);
    expect(replay.body).toEqual(first.body); // a mesma chave devolve a resposta guardada
  });
  it('editar o valor de uma mudança pendente a torna confirmada (51)', async () => {
    await call('POST', '/__test/reset');
    const coach = await login('aluno@exemplo.test');
    const cur = await read(coach);
    const body = asBody(cur);
    (body.days[0]!.blocks[1]!.items[0] as Record<string, unknown>).loadValue = 79;
    const r = await put(coach, body, String(cur.revision));
    expect(r.body.version.pendingChangeCount).toBe(1);
    expect(r.body.version.days[0].blocks[1].items[0].change.state).toBe('confirmed');
  });
  it('diferença (53): sete contagens, resumo e itens removidos', async () => {
    await call('POST', '/__test/reset');
    const coach = await login('aluno@exemplo.test');
    const d = await call('GET', `/v1/week-versions/${V}/diff`, coach);
    expect(d.status).toBe(200);
    expectContract('GET', `${R}/diff`, d);
    expect(Object.keys(d.body.counts)).toHaveLength(7);
    expect(d.body.counts.removed).toBe(1);
    expect(d.body.summaryText).toMatch(/^Subiu: \d+ · Desceu: \d+ · Trocado: \d+ · Adicionado: \d+ · Removido: 1/);
    const none = await call('GET', `/v1/week-versions/${PUBLISHED}/diff`, coach);
    expect(none.body.baseKind).toBe('none');
    expectContract('GET', `${R}/diff`, none);
    expectContract('GET', `${R}/diff`, await call('GET', `/v1/week-versions/${crypto.randomUUID()}/diff`, coach)); // 404
  });
  it('decisões (54): tudo ou nada; reverter devolve o valor; item já decidido dá 409', async () => {
    await call('POST', '/__test/reset');
    const coach = await login('aluno@exemplo.test');
    const cur = await read(coach);
    const items = cur.days[0]!.blocks.flatMap((b) => b.items).filter((i) => (i.change as { state?: string } | null)?.state === 'pending');
    expect(items).toHaveLength(2);
    const url = `/v1/week-versions/${V}/change-decisions`;
    const one = await call('PUT', url, coach, { decisions: [{ itemId: items[0]!.id, decision: 'revert' }] }, { 'if-match': String(cur.revision) });
    expect(one.status).toBe(200);
    expectContract('PUT', `${R}/change-decisions`, one);
    expect(one.body.pending).toHaveLength(1);
    expect(one.body.version.days[0].blocks[1].items[0].loadValue).toBe(78); // voltou ao valor de antes
    const rest = one.body.pending[0].itemId as string;
    const mixed = await call('PUT', url, coach, { decisions: [{ itemId: rest, decision: 'confirm' }, { itemId: items[0]!.id, decision: 'confirm' }] });
    expect(mixed.status).toBe(409);
    expect(mixed.body.error.code).toBe('CHANGE_NOT_PENDING');
    expectContract('PUT', `${R}/change-decisions`, mixed);
    expect((await read(coach)).days[0]!.blocks[1]!.items[1]!.change).toMatchObject({ state: 'pending' }); // nada foi gravado
    const stale = await call('PUT', url, coach, { decisions: [{ itemId: rest, decision: 'confirm' }] }, { 'if-match': '1' });
    expect(stale.body.error.code).toBe('REVISION_CONFLICT');
    expectContract('PUT', `${R}/change-decisions`, stale);
    const done = await call('PUT', url, coach, { decisions: [{ itemId: rest, decision: 'confirm' }] });
    expect(done.body.pending).toEqual([]);
    expect(done.body.validation.errors.some((e: { rule: string }) => e.rule === 'R12')).toBe(false);
    expectContract('PUT', `${R}/change-decisions`, done);
    expectContract('PUT', `${R}/change-decisions`, await call('PUT', url, coach, { decisions: [] })); // 400
    expectContract('PUT', `${R}/change-decisions`, await call('PUT', url, coach, { decisions: [{ itemId: crypto.randomUUID(), decision: 'confirm' }] })); // 404
    expectContract('PUT', `${R}/change-decisions`, await call('PUT', `/v1/week-versions/${PUBLISHED}/change-decisions`, coach, { decisions: [{ itemId: items[0]!.id, decision: 'confirm' }] })); // 409
  });
});

// ---- s4: PDF da semana e sessões (HIST-ET-017 e HIST-ET-018) ----
describe('servidor falso: PDF da semana, sessões e alertas de dor (rotas 59, 60 e 65 a 68)', () => {
  const V = '0190a000-0000-7000-8000-0000000a0001';
  const V_DRAFT = '0190a000-0000-7000-8000-0000000a00ee';
  const V_OPEN = '0190a000-0000-7000-8000-0000000a00dd';
  const D1 = '0190a000-0000-7000-8000-0000000000d1';
  const D2 = '0190a000-0000-7000-8000-0000000000d2';
  const D4 = '0190a000-0000-7000-8000-0000000000d4';
  const key = () => ({ 'idempotency-key': crypto.randomUUID() });
  const pdf = (who: string | undefined, id = V) => call('GET', `/v1/week-versions/${id}/pdf?meta=1`, who);

  it('rota 60 com meta=1: sempre 200, inclusive sem artefato; o arquivo só sai com o PDF pronto', async () => {
    await call('POST', '/__test/reset');
    const coach = await login('aluno@exemplo.test');
    const none = await pdf(coach);
    expect(none.status).toBe(200);
    expect(none.body.status).toBe('none');
    expect(none.body.artifactId).toBeNull();
    expectContract('GET', '/v1/week-versions/{versionId}/pdf', none);
    const file409 = await call('GET', `/v1/week-versions/${V}/pdf`, coach); // sem meta: o 409 vale só para quem pede o arquivo
    expect(file409.status).toBe(409);
    expect(file409.body.error.code).toBe('PDF_NOT_READY');
    expectContract('GET', '/v1/week-versions/{versionId}/pdf', file409);
    expectContract('GET', '/v1/week-versions/{versionId}/pdf', await call('GET', `/v1/week-versions/${V}/pdf?meta=2`, coach)); // 400
    expectContract('GET', '/v1/week-versions/{versionId}/pdf', await call('GET', '/v1/week-versions/x/pdf?meta=1', coach)); // 400
    expectContract('GET', '/v1/week-versions/{versionId}/pdf', await pdf(undefined)); // 401
    expectContract('GET', '/v1/week-versions/{versionId}/pdf', await pdf(await login('aluno-app@exemplo.test'))); // 403
  });
  it('rota 59: exige Idempotency-Key, devolve pending, repete o mesmo artefato enquanto trabalha e termina em ready', async () => {
    await call('POST', '/__test/reset');
    const coach = await login('aluno@exemplo.test');
    await call('POST', '/__test/pdf', undefined, { final: 'ready', polls: 1 });
    expectContract('POST', '/v1/week-versions/{versionId}/pdf', await call('POST', `/v1/week-versions/${V}/pdf`, coach, {})); // 422: sem chave
    expectContract('POST', '/v1/week-versions/{versionId}/pdf', await call('POST', `/v1/week-versions/${V_DRAFT}/pdf`, coach, {}, key())); // 409
    const first = await call('POST', `/v1/week-versions/${V}/pdf`, coach, {}, key());
    expect(first.status).toBe(202);
    expect(first.body.status).toBe('pending');
    expectContract('POST', '/v1/week-versions/{versionId}/pdf', first);
    const again = await call('POST', `/v1/week-versions/${V}/pdf`, coach, {}, key());
    expect(again.body.artifactId).toBe(first.body.artifactId);
    const polled = [(await pdf(coach)).body.status, (await pdf(coach)).body.status];
    expect(polled).toEqual(['rendering', 'ready']);
    const ready = await pdf(coach);
    expectContract('GET', '/v1/week-versions/{versionId}/pdf', ready);
    expect(ready.body.fileName).toMatch(/^[A-Za-z0-9_]{1,80}\.pdf$/);
    const file = await fetch(`${base}/v1/week-versions/${V}/pdf`, { headers: { authorization: `Bearer ${coach}` } });
    expect(file.status).toBe(200);
    expect(file.headers.get('content-type')).toBe('application/pdf');
    expect(file.headers.get('cache-control')).toBe('private, no-store');
    expect(file.headers.get('content-disposition')).toContain('Aluno_Exemplo_Sem_3.pdf');
    expect((await file.text()).startsWith('%PDF-')).toBe(true);
    const next = await call('POST', `/v1/week-versions/${V}/pdf`, coach, {}, key()); // pronto: o pedido cria outro artefato
    expect(next.body.artifactId).not.toBe(first.body.artifactId);
    expect((await call('GET', '/__test/pdf-log')).body).toHaveLength(3);
  });
  it('qa_failed e failed: o estado traz problems com sugestão e failureCode; o arquivo dá 409 PDF_QA_FAILED', async () => {
    await call('POST', '/__test/reset');
    const coach = await login('aluno@exemplo.test');
    await call('POST', '/__test/pdf', undefined, { state: 'qa_failed' });
    const qa = await pdf(coach);
    expect(qa.body.status).toBe('qa_failed');
    expect(qa.body.problems[0].suggestion).toContain('Parte 1 e Parte 2');
    expectContract('GET', '/v1/week-versions/{versionId}/pdf', qa);
    const file = await call('GET', `/v1/week-versions/${V}/pdf`, coach);
    expect(file.body.error.code).toBe('PDF_QA_FAILED');
    expectContract('GET', '/v1/week-versions/{versionId}/pdf', file);
    await call('POST', '/__test/pdf', undefined, { state: 'failed' });
    const failed = await pdf(coach);
    expect(failed.body.failureCode).toBe('PDF_RENDER_FAILED');
    expectContract('GET', '/v1/week-versions/{versionId}/pdf', failed);
  });
  it('rotas 65 e 66: sessões do aluno do treinador, mais recente primeiro, com o selo e sem nota na lista', async () => {
    await call('POST', '/__test/reset');
    const coach = await login('aluno@exemplo.test');
    const list = await call('GET', `/v1/athletes/${D2}/sessions`, coach);
    expect(list.status).toBe(200);
    expect(list.body.items).toHaveLength(3);
    expect(list.body.items[0].madeOnSupersededVersion).toBe(true);
    expect(list.body.items[0]).not.toHaveProperty('note');
    expectContract('GET', '/v1/athletes/{athleteId}/sessions', list);
    await call('POST', '/__test/seed-sessions', undefined, { athleteId: D2, count: 60 });
    const p1 = await call('GET', `/v1/athletes/${D2}/sessions?limit=50`, coach);
    expect(p1.body.items).toHaveLength(50);
    expect(p1.body.nextCursor).not.toBeNull();
    const p2 = await call('GET', `/v1/athletes/${D2}/sessions?limit=50&cursor=${p1.body.nextCursor}`, coach);
    expect(p2.body.items).toHaveLength(13);
    expectContract('GET', '/v1/athletes/{athleteId}/sessions', p2);
    const one = await call('GET', `/v1/sessions/${list.body.items[0].id}`, coach);
    expect(one.body.note).toBe('Cansada no fim do treino.');
    expect(one.body.sets.length).toBeGreaterThan(0);
    expectContract('GET', '/v1/sessions/{sessionId}', one);
    expectContract('GET', '/v1/athletes/{athleteId}/sessions', await call('GET', `/v1/athletes/${D1}/sessions`, coach)); // 404: aluno de outro treinador
    expectContract('GET', '/v1/athletes/{athleteId}/sessions', await call('GET', `/v1/athletes/${D2}/sessions?limit=0`, coach)); // 400
    expectContract('GET', '/v1/athletes/{athleteId}/sessions', await call('GET', `/v1/athletes/${D2}/sessions`)); // 401
    expectContract('GET', '/v1/athletes/{athleteId}/sessions', await call('GET', `/v1/athletes/${D2}/sessions`, await login('aluno-app@exemplo.test'))); // 403
    expectContract('GET', '/v1/sessions/{sessionId}', await call('GET', `/v1/sessions/${crypto.randomUUID()}`, coach)); // 404
    expectContract('GET', '/v1/sessions/{sessionId}', await call('GET', '/v1/sessions/x', coach)); // 400
    const empty = await call('GET', `/v1/athletes/${D4}/sessions`, await login('admin@exemplo.test'));
    expect(empty.body.items).toEqual([]);
    expectContract('GET', '/v1/athletes/{athleteId}/sessions', empty);
  });
  it('rotas 67 e 68: a fila só traz alunos com autorização de saúde em vigor; 403 CONSENT_REQUIRED traz kinds; repetir devolve 204', async () => {
    await call('POST', '/__test/reset');
    const coach = await login('aluno@exemplo.test');
    const admin = await login('admin@exemplo.test');
    const q = await call('GET', '/v1/pain-alerts?unseen=true', coach);
    expect(q.body.items.map((i: { athleteName: string }) => i.athleteName)).toEqual(['Bruna Exemplo', 'Bruna Exemplo']); // Carlos (revogada) fica fora
    expectContract('GET', '/v1/pain-alerts', q);
    const all = await call('GET', '/v1/pain-alerts?unseen=true', admin);
    expect(all.body.items).toHaveLength(2); // Aluno Um tem texto antigo: fica fora
    await call('POST', '/__test/consent', undefined, { athleteId: D1, kind: 'health', state: 'granted', stale: false });
    expect((await call('GET', '/v1/pain-alerts?unseen=true', admin)).body.items).toHaveLength(3);
    const id = q.body.items[0].id as string;
    const seen = await call('POST', `/v1/pain-alerts/${id}/seen`, coach);
    expect(seen.status).toBe(204);
    expectContract('POST', '/v1/pain-alerts/{alertId}/seen', seen);
    expect((await call('POST', `/v1/pain-alerts/${id}/seen`, coach)).status).toBe(204);
    expect((await call('GET', '/v1/pain-alerts?unseen=true', coach)).body.items).toHaveLength(1);
    await call('POST', '/__test/consent', undefined, { athleteId: D2, kind: 'health', state: 'revoked' });
    const blocked = await call('POST', `/v1/pain-alerts/${q.body.items[1].id}/seen`, coach);
    expect(blocked.status).toBe(403);
    expect(blocked.body.error.code).toBe('CONSENT_REQUIRED');
    expect(blocked.body.error.details).toEqual([{ kinds: ['health'] }]);
    expectContract('POST', '/v1/pain-alerts/{alertId}/seen', blocked);
    expectContract('POST', '/v1/pain-alerts/{alertId}/seen', await call('POST', `/v1/pain-alerts/${crypto.randomUUID()}/seen`, coach)); // 404
    expectContract('POST', '/v1/pain-alerts/{alertId}/seen', await call('POST', '/v1/pain-alerts/x/seen', coach)); // 400
    expectContract('GET', '/v1/pain-alerts', await call('GET', '/v1/pain-alerts?unseen=false', coach)); // 400
    expectContract('GET', '/v1/pain-alerts', await call('GET', '/v1/pain-alerts')); // 401
    expectContract('GET', '/v1/pain-alerts', await call('GET', '/v1/pain-alerts', await login('aluno-app@exemplo.test'))); // 403
    await call('POST', '/__test/pain-fail-next', undefined, { on: true });
    expectContract('POST', '/v1/pain-alerts/{alertId}/seen', await call('POST', `/v1/pain-alerts/${q.body.items[1].id}/seen`, coach)); // 500
  });
});

// ---- meals (HIST-ET-023): rotas 85, 89 e 90 ----
describe('servidor falso: refeições e foto (rotas 85, 89 e 90)', () => {
  const D1 = '0190a000-0000-7000-8000-0000000000d1';
  const D2 = '0190a000-0000-7000-8000-0000000000d2';
  const D4 = '0190a000-0000-7000-8000-0000000000d4';
  const PHOTO = '0190a000-0000-7000-8000-000002310001';
  const SUMMARY = '/v1/athletes/{athleteId}/meals/summary';
  const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  const yesterday = () => { const d = new Date(`${today()}T12:00:00Z`); d.setUTCDate(d.getUTCDate() - 1); return d.toISOString().slice(0, 10); };
  const raw = (path: string, headers: Record<string, string> = {}) => fetch(base + path, { headers });

  it('rota 85: resumo só das confirmadas, "sem valor", dia no fuso da equipe e cada recusa no formato do contrato', async () => {
    await call('POST', '/__test/reset');
    const coach = await login('aluno@exemplo.test');
    const day = await call('GET', `/v1/athletes/${D2}/meals/summary?date=${today()}`, coach);
    expect(day.status).toBe(200);
    expectContract('GET', SUMMARY, day);
    expect(day.body.totals).toEqual({ kcal: 1070, proteinG: 64, carbsG: 125.5, fatG: 29.5 });
    expect([day.body.confirmedCount, day.body.withoutValueCount, day.body.items.length]).toEqual([3, 1, 4]);
    expect(day.body.items.every((i: { analysis: unknown }) => i.analysis === null)).toBe(true);
    const prev = await call('GET', `/v1/athletes/${D2}/meals/summary?date=${yesterday()}`, coach);
    expect(prev.body.items.map((i: { description: string }) => i.description)).toEqual(['Ceia da véspera']); // 23h30 de ontem, já amanhã em UTC
    const empty = await call('GET', `/v1/athletes/${D2}/meals/summary?date=2020-01-01`, coach);
    expect(empty.body).toMatchObject({ totals: { kcal: 0, proteinG: 0, carbsG: 0, fatG: 0 }, items: [], confirmedCount: 0, withoutValueCount: 0 });
    expect((await call('GET', `/v1/athletes/${D1}/meals/summary?date=${today()}`, coach)).status).toBe(404); // D1 tem outro treinador
    await call('POST', '/__test/consent', undefined, { athleteId: D2, kind: 'health_diary', state: 'granted', stale: true });
    const stale = await call('GET', `/v1/athletes/${D2}/meals/summary?date=${today()}`, coach);
    expect([stale.status, stale.body.error.code, stale.body.error.details]).toEqual([403, 'CONSENT_REQUIRED', [{ kinds: ['health_diary'] }]]);
    expectContract('GET', SUMMARY, stale);
    expectContract('GET', SUMMARY, await call('GET', `/v1/athletes/${D2}/meals/summary`, coach)); // 400
    expectContract('GET', SUMMARY, await call('GET', `/v1/athletes/x/meals/summary?date=${today()}`, coach)); // 404
    expectContract('GET', SUMMARY, await call('GET', `/v1/athletes/${D4}/meals/summary?date=${today()}`, coach)); // 404: sem vínculo
    const admin = await call('GET', `/v1/athletes/${D2}/meals/summary?date=${today()}`, await login('admin@exemplo.test'));
    expect([admin.status, admin.body.error.code]).toEqual([403, 'FORBIDDEN']);
    expectContract('GET', SUMMARY, admin);
    expectContract('GET', SUMMARY, await call('GET', `/v1/athletes/${D2}/meals/summary?date=${today()}`)); // 401
  });

  it('rotas 89 e 90: link no formato do contrato; a foto abre sem Authorization; assinatura errada 404; vencido 410; revogada 403', async () => {
    await call('POST', '/__test/reset');
    const coach = await login('aluno@exemplo.test');
    const l = await call('GET', `/v1/photos/${PHOTO}/link`, coach);
    expectContract('GET', '/v1/photos/{photoId}/link', l);
    expect(l.body.url).toMatch(/^\/v1\/photos\/[0-9a-f-]{36}\/content\?exp=[0-9]{1,12}&u=[0-9a-f-]{36}\.[0-9a-f-]{36}&sig=[0-9a-f]{64}$/);
    expect(Date.parse(l.body.expiresAt) - Date.now()).toBeGreaterThan(290_000);
    const ok = await raw(l.body.url);
    expect(ok.status).toBe(200);
    expect(ok.headers.get('content-type')).toBe('image/jpeg');
    expect(ok.headers.get('cache-control')).toBe('private, no-store');
    expect(ok.headers.get('x-content-type-options')).toBe('nosniff');
    const bytes = new Uint8Array(await ok.arrayBuffer());
    expect([...bytes.slice(0, 3)]).toEqual([0xff, 0xd8, 0xff]);
    expect(Buffer.from(bytes).includes(Buffer.from('Exif'))).toBe(false);
    const tampered = l.body.url.replace(/sig=(.)/, (_: string, c: string) => `sig=${c === 'a' ? 'b' : 'a'}`);
    const bad = await call('GET', tampered);
    expect(bad.status).toBe(404);
    expectContract('GET', '/v1/photos/{photoId}/content', bad);
    expect((await call('GET', l.body.url.replace(PHOTO, '0190a000-0000-7000-8000-000002310999'))).status).toBe(404); // outro photoId no caminho
    await call('POST', '/__test/meals-expire-next', undefined, { on: true });
    const expired = await call('GET', l.body.url);
    expect([expired.status, expired.body.error.code]).toEqual([410, 'LINK_EXPIRED']);
    expectContract('GET', '/v1/photos/{photoId}/content', expired);
    await call('POST', '/__test/consent', undefined, { athleteId: D2, kind: 'health', state: 'revoked' });
    const revoked = await call('GET', l.body.url); // a mesma url, ainda nos 300 s
    expect([revoked.status, revoked.body.error.details]).toEqual([403, [{ kinds: ['health'] }]]);
    expectContract('GET', '/v1/photos/{photoId}/content', revoked);
    expectContract('GET', '/v1/photos/{photoId}/link', await call('GET', `/v1/photos/${PHOTO}/link`, coach)); // 403
    await call('POST', '/__test/consent', undefined, { athleteId: D2, kind: 'health', state: 'granted' });
    await call('POST', '/__test/meals-delete-photo', undefined, { photoId: PHOTO });
    expectContract('GET', '/v1/photos/{photoId}/content', await call('GET', l.body.url)); // 404: foto apagada
    expectContract('GET', '/v1/photos/{photoId}/link', await call('GET', `/v1/photos/${PHOTO}/link`, coach)); // 404
    expectContract('GET', '/v1/photos/{photoId}/link', await call('GET', '/v1/photos/x/link', coach)); // 400
    const day = await call('GET', `/v1/athletes/${D2}/meals/summary?date=${today()}`, coach);
    expect(day.body.items.every((i: { photoId: string | null }) => i.photoId === null)).toBe(true); // a refeição fica sem foto
    const log = (await call('GET', '/__test/meals-log')).body as Array<{ route: string; authorization?: boolean }>;
    expect(log.filter((x) => x.route === 'content').every((x) => x.authorization === false)).toBe(true);
  });
});

// ---- album (HIST-ET-026): rota 93, e as rotas 89 e 90 (dono: meals) com foto de álbum ----
describe('servidor falso: álbum do aluno (rota 93) e foto do álbum (rotas 89 e 90)', () => {
  const D1 = '0190a000-0000-7000-8000-0000000000d1';
  const D2 = '0190a000-0000-7000-8000-0000000000d2';
  const D4 = '0190a000-0000-7000-8000-0000000000d4';
  const P = (n: number) => `0190a000-0000-7000-8000-000002600${String(n).padStart(3, '0')}`;
  const ALBUM = '/v1/athletes/{athleteId}/album';
  const coachGrant = () => call('POST', '/__test/consent', undefined, { athleteId: D2, kind: 'album_coach', state: 'granted' });

  it('rota 93: só dados da foto, dia e criação decrescentes, páginas por cursor, e cada recusa no formato do contrato', async () => {
    await call('POST', '/__test/reset');
    const coach = await login('aluno@exemplo.test');
    const declined = await call('GET', `/v1/athletes/${D2}/album`, coach); // album_coach recusada no início
    expect([declined.status, declined.body.error.code, declined.body.error.details]).toEqual([403, 'CONSENT_REQUIRED', [{ kinds: ['album_coach'] }]]);
    expectContract('GET', ALBUM, declined);
    await coachGrant();
    const all = await call('GET', `/v1/athletes/${D2}/album`, coach);
    expectContract('GET', ALBUM, all);
    expect(all.body.items.map((i: { photoId: string }) => i.photoId)).toEqual([P(5), P(4), P(3), P(2), P(1)]);
    expect(Object.keys(all.body.items[0]).sort()).toEqual(['angle', 'createdAt', 'height', 'photoId', 'takenOn', 'width']); // nunca link
    expect(all.body.nextCursor).toBeNull();
    const p1 = await call('GET', `/v1/athletes/${D2}/album?limit=2`, coach);
    expect(p1.body.items).toHaveLength(2);
    const p2 = await call('GET', `/v1/athletes/${D2}/album?limit=2&cursor=${p1.body.nextCursor}`, coach);
    expect(p2.body.items.map((i: { photoId: string }) => i.photoId)).toEqual([P(3), P(2)]);
    expectContract('GET', ALBUM, await call('GET', `/v1/athletes/${D2}/album?limit=101`, coach)); // 400
    expectContract('GET', ALBUM, await call('GET', `/v1/athletes/${D2}/album?cursor=x`, coach)); // 400
    expectContract('GET', ALBUM, await call('GET', '/v1/athletes/x/album', coach)); // 404
    expect((await call('GET', `/v1/athletes/${D1}/album`, coach)).status).toBe(404); // outro treinador
    expectContract('GET', ALBUM, await call('GET', `/v1/athletes/${D4}/album`, coach)); // 404: sem vínculo
    await call('POST', '/__test/consent', undefined, { athleteId: D2, kind: 'album', state: 'granted', stale: true });
    const stale = await call('GET', `/v1/athletes/${D2}/album`, coach);
    expect([stale.status, stale.body.error.details]).toEqual([403, [{ kinds: ['album'] }]]);
    const admin = await call('GET', `/v1/athletes/${D2}/album`, await login('admin@exemplo.test'));
    expect([admin.status, admin.body.error.code]).toEqual([403, 'FORBIDDEN']);
    expectContract('GET', ALBUM, admin);
    expectContract('GET', ALBUM, await call('GET', `/v1/athletes/${D2}/album`)); // 401
    expect((await call('GET', '/__test/album-log')).body).toHaveLength(3); // só as três listas permitidas
  });

  it('rotas 89 e 90 com foto de álbum: exigem album e album_coach; revogar fecha o link já emitido; apagada some', async () => {
    await call('POST', '/__test/reset');
    const coach = await login('aluno@exemplo.test');
    const denied = await call('GET', `/v1/photos/${P(3)}/link`, coach);
    expect([denied.status, denied.body.error.details]).toEqual([403, [{ kinds: ['album_coach'] }]]);
    await coachGrant();
    const l = await call('GET', `/v1/photos/${P(3)}/link`, coach);
    expectContract('GET', '/v1/photos/{photoId}/link', l);
    const ok = await fetch(base + l.body.url);
    expect([ok.status, ok.headers.get('content-type'), ok.headers.get('cache-control')]).toEqual([200, 'image/jpeg', 'private, no-store']);
    await call('POST', '/__test/consent', undefined, { athleteId: D2, kind: 'album_coach', state: 'revoked' });
    const revoked = await call('GET', l.body.url); // a mesma url, ainda nos 300 s
    expect([revoked.status, revoked.body.error.details]).toEqual([403, [{ kinds: ['album_coach'] }]]);
    expectContract('GET', '/v1/photos/{photoId}/content', revoked);
    await coachGrant();
    await call('POST', '/__test/album-delete', undefined, { photoId: P(3) });
    expectContract('GET', '/v1/photos/{photoId}/link', await call('GET', `/v1/photos/${P(3)}/link`, coach)); // 404
    expect((await call('GET', l.body.url)).status).toBe(404);
    const list = await call('GET', `/v1/athletes/${D2}/album`, coach);
    expect(list.body.items.map((i: { photoId: string }) => i.photoId)).not.toContain(P(3));
    const meal = await call('GET', '/v1/photos/0190a000-0000-7000-8000-000002310001/link', coach); // a foto de refeição segue a regra dela
    expect(meal.status).toBe(200);
  });
});

// ---- measurements (HIST-ET-025): rota 92 ----
describe('servidor falso: medidas do aluno (rota 92)', () => {
  const D1 = '0190a000-0000-7000-8000-0000000000d1';
  const D2 = '0190a000-0000-7000-8000-0000000000d2';
  const D4 = '0190a000-0000-7000-8000-0000000000d4';
  const ROUTE = '/v1/athletes/{athleteId}/measurements';
  const list = (token: string | undefined, id = D2, q = '') => call('GET', `/v1/athletes/${id}/measurements${q}`, token);

  it('ordem decrescente, páginas sem repetição nem falta, filtros e cada recusa no formato do contrato', async () => {
    await call('POST', '/__test/reset');
    const coach = await login('aluno@exemplo.test');
    const first = await list(coach);
    expect(first.status).toBe(200);
    expectContract('GET', ROUTE, first);
    expect(first.body.items.map((i: { measuredOn: string; weightKg: number }) => [i.measuredOn, i.weightKg])).toEqual([
      ['2026-11-15', 78.1], ['2026-11-08', 78.9], ['2026-11-01', 79.6], ['2026-11-01', 80],
    ]); // mesma data: a mais recente primeiro
    expect(first.body.nextCursor).toBeNull();
    await call('POST', '/__test/measurements-bulk', undefined, { count: 120 });
    const p1 = await list(coach, D2, '?limit=100');
    expect([p1.body.items.length, typeof p1.body.nextCursor]).toEqual([100, 'string']);
    const p2 = await list(coach, D2, `?limit=100&cursor=${p1.body.nextCursor}`);
    expectContract('GET', ROUTE, p2);
    expect([p2.body.items.length, p2.body.nextCursor]).toEqual([24, null]);
    const ids = [...p1.body.items, ...p2.body.items].map((i: { id: string }) => i.id);
    expect(new Set(ids).size).toBe(124);
    const ranged = await list(coach, D2, '?from=2026-11-08&to=2026-11-15');
    expect(ranged.body.items.every((i: { measuredOn: string }) => i.measuredOn >= '2026-11-08' && i.measuredOn <= '2026-11-15')).toBe(true);
    expectContract('GET', ROUTE, await list(coach, D2, '?limit=101')); // 400
    expect((await list(coach, D2, '?limit=101')).status).toBe(400);
    expectContract('GET', ROUTE, await list(coach, D2, '?from=2026-13-01')); // 400
    expectContract('GET', ROUTE, await list(coach, D2, '?cursor=xyz')); // 400
    const backwards = await list(coach, D2, '?from=2026-11-15&to=2026-11-01');
    expect(backwards.status).toBe(422);
    expectContract('GET', ROUTE, backwards);
  });

  it('acesso: só o treinador vinculado com (a) e (f) em vigor; texto antigo vale como não concedida', async () => {
    await call('POST', '/__test/reset');
    const coach = await login('aluno@exemplo.test');
    for (const [id, why] of [[D1, 'outro treinador'], [D4, 'sem vínculo'], ['x', 'id mal escrito']] as const) {
      const r = await list(coach, id);
      expect(r.status, why).toBe(404);
      expectContract('GET', ROUTE, r);
    }
    const admin = await list(await login('admin@exemplo.test'));
    expect([admin.status, admin.body.error.code]).toEqual([403, 'FORBIDDEN']);
    expectContract('GET', ROUTE, admin);
    await call('POST', '/__test/consent', undefined, { athleteId: D2, kind: 'health_diary', state: 'granted', stale: true });
    const stale = await list(coach);
    expect([stale.status, stale.body.error.code, stale.body.error.details]).toEqual([403, 'CONSENT_REQUIRED', [{ kinds: ['health_diary'] }]]);
    expectContract('GET', ROUTE, stale);
    await call('POST', '/__test/consent', undefined, { athleteId: D2, kind: 'health', state: 'revoked' });
    expect((await list(coach)).body.error.details).toEqual([{ kinds: ['health', 'health_diary'] }]);
    expectContract('GET', ROUTE, await list(undefined)); // 401
  });
});

// ---- closing (HIST-ET-028): rotas 24 e 26 ----
describe('servidor falso: uso de IA (rota 24) e CSV da auditoria (rota 26)', () => {
  const raw = async (path: string, token?: string) => {
    const res = await fetch(base + path, { headers: token ? { authorization: `Bearer ${token}` } : {} });
    return { status: res.status, headers: res.headers, bytes: new Uint8Array(await res.arrayBuffer()) };
  };

  it('rota 24: administrador lê; aviso de 80% pela mesma conta da API; recusas no formato do contrato', async () => {
    await call('POST', '/__test/reset');
    const admin = await login('admin@exemplo.test');
    const ok = await call('GET', '/v1/team/ai-usage', admin);
    expect(ok.status).toBe(200);
    expectContract('GET', '/v1/team/ai-usage', ok);
    expect(ok.body.warn80).toBe(false);
    await call('POST', '/__test/closing-usage', undefined, { limitMicro: 1_000_000, spentMicro: 799_999, reservedMicro: 0 });
    expect((await call('GET', '/v1/team/ai-usage', admin)).body.warn80).toBe(false);
    await call('POST', '/__test/closing-usage', undefined, { spentMicro: 800_000 });
    expect((await call('GET', '/v1/team/ai-usage', admin)).body.warn80).toBe(true);
    await call('POST', '/__test/closing-usage', undefined, { limitMicro: 0 });
    expect((await call('GET', '/v1/team/ai-usage', admin)).body.warn80).toBe(false);
    expect((await call('GET', '/v1/team/ai-usage?month=2026-11', admin)).body.month).toBe('2026-11');
    const bad = await call('GET', '/v1/team/ai-usage?month=2026-13', admin);
    expect(bad.status).toBe(400);
    expectContract('GET', '/v1/team/ai-usage', bad);
    const coach = await call('GET', '/v1/team/ai-usage', await login('aluno@exemplo.test'));
    expect([coach.status, coach.body.error.code]).toEqual([403, 'FORBIDDEN']);
    expectContract('GET', '/v1/team/ai-usage', coach);
    expectContract('GET', '/v1/team/ai-usage', await call('GET', '/v1/team/ai-usage')); // 401
    await call('POST', '/__test/closing-usage', undefined, { status: 500 });
    expectContract('GET', '/v1/team/ai-usage', await call('GET', '/v1/team/ai-usage', admin)); // 500
  });

  it('rota 26: BOM, ";" e CRLF, dia final inclusive no fuso da equipe, filtros e cabeçalhos do arquivo', async () => {
    await call('POST', '/__test/reset');
    const admin = await login('admin@exemplo.test');
    const r = await raw('/v1/audit/export.csv?from=2026-12-10&to=2026-12-10', admin);
    expect(r.status).toBe(200);
    expect(r.headers.get('content-type')).toBe('text/csv; charset=utf-8');
    expect(r.headers.get('content-disposition')).toBe('attachment; filename="auditoria-2026-12-10-2026-12-10.csv"');
    expect(r.headers.get('cache-control')).toBe('private, no-store');
    expect([...r.bytes.slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
    const lines = new TextDecoder().decode(r.bytes.slice(3)).split('\r\n');
    expect(lines[0]).toBe('data_hora;ator_id;ator_papel;acao;aluno_id;tipo_objeto;objeto_id;requisicao');
    expect(lines.slice(1, -1).map((l) => l.split(';').slice(0, 1)[0])).toEqual(['2026-12-10 07:00:00', '2026-12-10 12:00:00']);
    expect(lines.at(-1)).toBe('');
    const D2 = '0190a000-0000-7000-8000-0000000000d2';
    const bySubject = await raw(`/v1/audit/export.csv?from=2026-12-01&to=2026-12-31&subjectId=${D2}`, admin);
    expect(new TextDecoder().decode(bySubject.bytes).split('\r\n').filter(Boolean)).toHaveLength(2);
    const log = (await call('GET', '/__test/closing-csv-log')).body as { subjectId: string | null }[];
    expect(log.at(-1)!.subjectId).toBe(D2);
  });

  it('rota 26: 400, 403, 422 e 401 no formato do contrato', async () => {
    await call('POST', '/__test/reset');
    const admin = await login('admin@exemplo.test');
    const R = '/v1/audit/export.csv';
    for (const q of ['', '?from=2026-12-01', '?from=2026-02-30&to=2026-03-01', '?from=2026-12-01&to=2026-12-02&actorId=x', '?from=2026-12-01&to=2026-12-02&action=nada']) {
      const r = await call('GET', `${R}${q}`, admin);
      expect(r.status, q).toBe(400);
      expectContract('GET', R, r);
    }
    for (const q of ['?from=2026-12-02&to=2026-12-01', '?from=2025-12-01&to=2026-12-02']) { // 367 dias
      const r = await call('GET', `${R}${q}`, admin);
      expect(r.status, q).toBe(422);
      expectContract('GET', R, r);
    }
    expect((await raw(`${R}?from=2025-12-02&to=2026-12-02`, admin)).status).toBe(200); // 366 dias
    for (const email of ['aluno@exemplo.test', 'aluno-app@exemplo.test']) {
      const r = await call('GET', `${R}?from=2026-12-01&to=2026-12-02`, await login(email));
      expect([r.status, r.body.error.code], email).toEqual([403, 'FORBIDDEN']);
      expectContract('GET', R, r);
    }
    expectContract('GET', R, await call('GET', `${R}?from=2026-12-01&to=2026-12-02`)); // 401
  });
});
