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
  if (schema.format === 'uuid' && !UUID.test(String(value))) out.push(`${at}: uuid inválido`);
  if (schema.format === 'date-time' && Number.isNaN(Date.parse(String(value)))) out.push(`${at}: data inválida`);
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

async function call(method: string, path: string, token?: string, json?: unknown) {
  const res = await fetch(base + path, {
    method,
    headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), ...(json ? { 'content-type': 'application/json' } : {}) },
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
