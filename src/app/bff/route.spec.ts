import { http, HttpResponse } from 'msw';
import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { server } from '@/test/msw';

const session = vi.hoisted(() => ({ token: 'tok-secreto' as string | null }));
vi.mock('@/lib/session', () => ({ getSessionToken: async () => session.token }));

import { DELETE, GET, POST } from './[...path]/route';

const API = 'http://api.test';
const ctx = (path: string[]) => ({ params: Promise.resolve({ path }) });
const req = (method: string, headers: Record<string, string>, body?: string, url = 'http://localhost:4311/bff/athletes?x=1') =>
  new NextRequest(url, { method, headers: { host: 'localhost:4311', ...headers }, body });

let seen: Headers | null = null;
let seenUrl = '';
beforeEach(() => {
  session.token = 'tok-secreto';
  seen = null;
  vi.stubEnv('API_BASE_URL', API);
  server.use(http.all(`${API}/v1/*`, async ({ request }) => {
    seen = request.headers;
    seenUrl = request.url;
    const out: Record<string, string> = { 'content-type': 'application/json' };
    const q = new URL(request.url).searchParams;
    for (const h of ['content-disposition', 'etag', 'retry-after', 'x-request-id']) {
      const v = q.get(`echo-${h}`);
      if (v) out[h] = v;
    }
    return new HttpResponse(JSON.stringify({ ok: true }), { status: 200, headers: out });
  }));
});

describe('BFF origem (critério 4)', () => {
  it('Sec-Fetch-Site cross-site responde 403', async () => {
    const res = await GET(req('GET', { 'sec-fetch-site': 'cross-site' }), ctx(['athletes']));
    expect(res.status).toBe(403);
    expect(seen).toBeNull();
  });
  it('sem Sec-Fetch-Site e com Origin de outro host responde 403', async () => {
    const res = await POST(req('POST', { origin: 'https://outro.example', 'content-type': 'application/json' }, '{}'), ctx(['x']));
    expect(res.status).toBe(403);
  });
  it('Origin ilegível responde 403', async () => {
    const res = await GET(req('GET', { origin: 'não é url' }), ctx(['x']));
    expect(res.status).toBe(403);
  });
  it('sem nenhum dos dois cabeçalhos responde 403', async () => {
    const res = await GET(req('GET', {}), ctx(['x']));
    expect(res.status).toBe(403);
  });
  it('Origin do mesmo host passa', async () => {
    const res = await GET(req('GET', { origin: 'http://localhost:4311' }), ctx(['athletes']));
    expect(res.status).toBe(200);
  });
  it('POST sem JSON responde 415', async () => {
    const res = await POST(req('POST', { 'sec-fetch-site': 'same-origin', 'content-type': 'text/plain' }, 'a'), ctx(['x']));
    expect(res.status).toBe(415);
  });
  it('sem cookie responde 401', async () => {
    session.token = null;
    const res = await GET(req('GET', { 'sec-fetch-site': 'same-origin' }), ctx(['x']));
    expect(res.status).toBe(401);
    expect(seen).toBeNull();
  });
  it('com cookie repassa Authorization: Bearer, caminho e consulta', async () => {
    const res = await GET(req('GET', { 'sec-fetch-site': 'same-origin' }), ctx(['athletes']));
    expect(res.status).toBe(200);
    expect(seen!.get('authorization')).toBe('Bearer tok-secreto');
    expect(seen!.get('x-evo-client')).toBe('web/0.7.1');
    expect(seenUrl).toBe(`${API}/v1/athletes?x=1`);
  });
  it('o token nunca volta no corpo nem nos cabeçalhos', async () => {
    const res = await GET(req('GET', { 'sec-fetch-site': 'same-origin' }), ctx(['athletes']));
    expect(await res.text()).not.toContain('tok-secreto');
    expect([...res.headers.values()].join(' ')).not.toContain('tok-secreto');
  });
});

describe('BFF cabeçalhos (critério 4a)', () => {
  it('repassa na ida idempotency-key, if-match e x-request-id', async () => {
    await POST(req('POST', {
      'sec-fetch-site': 'same-origin', 'content-type': 'application/json',
      'idempotency-key': 'k-1', 'if-match': '"v3"', 'x-request-id': 'r-9',
    }, '{"a":1}'), ctx(['athletes']));
    expect(seen!.get('idempotency-key')).toBe('k-1');
    expect(seen!.get('if-match')).toBe('"v3"');
    expect(seen!.get('x-request-id')).toBe('r-9');
  });
  it('repassa na volta content-disposition, etag, retry-after e x-request-id', async () => {
    const qs = new URLSearchParams({ 'echo-content-disposition': 'attachment; filename="semana.pdf"', 'echo-etag': '"v4"', 'echo-retry-after': '12', 'echo-x-request-id': 'r-10' });
    const res = await GET(req('GET', { 'sec-fetch-site': 'same-origin' }, undefined, `http://localhost:4311/bff/athletes?${qs}`), ctx(['athletes']));
    expect(res.headers.get('content-disposition')).toBe('attachment; filename="semana.pdf"');
    expect(res.headers.get('etag')).toBe('"v4"');
    expect(res.headers.get('retry-after')).toBe('12');
    expect(res.headers.get('x-request-id')).toBe('r-10');
    expect(res.headers.get('cache-control')).toBe('no-store');
  });
  it('cabeçalho ausente não é inventado, na ida e na volta', async () => {
    const res = await DELETE(req('DELETE', { 'sec-fetch-site': 'same-origin', 'content-type': 'application/json' }, '{}'), ctx(['athletes', '1']));
    expect(seen!.has('idempotency-key')).toBe(false);
    expect(seen!.has('if-match')).toBe(false);
    expect(seen!.has('x-request-id')).toBe(false);
    expect(res.headers.has('content-disposition')).toBe(false);
    expect(res.headers.has('etag')).toBe(false);
    expect(res.headers.has('retry-after')).toBe(false);
    expect(res.headers.has('x-request-id')).toBe(false);
  });
});

describe('BFF caminho e API fora do ar', () => {
  const same = { 'sec-fetch-site': 'same-origin' };
  it.each([[['..', 'healthz']], [['%2e%2e', 'healthz']], [['athletes', '..%2F..%2Fhealthz']], [['athletes', '..', '..', 'healthz']], [['a\\..\\b']], [['%zz']]])(
    'caminho que tenta sair de /v1 responde 404 e não chega à API: %j', async (path) => {
      const res = await GET(req('GET', same), ctx(path));
      expect(res.status).toBe(404);
      expect(seen).toBeNull();
    });
  it('interrogação dentro de um segmento não vira consulta', async () => {
    await GET(req('GET', same, undefined, 'http://localhost:4311/bff/athletes'), ctx(['athletes', 'a?admin=1']));
    expect(seenUrl).toBe(`${API}/v1/athletes/a%3Fadmin%3D1`);
  });
  it('API fora do ar responde 502 com mensagem clara e sem detalhe interno', async () => {
    server.use(http.all(`${API}/v1/*`, () => HttpResponse.error()));
    const res = await GET(req('GET', same), ctx(['athletes']));
    expect(res.status).toBe(502);
    expect(await res.json()).toEqual({ error: { code: 'UPSTREAM_UNAVAILABLE', message: 'O sistema está fora do ar. Tente de novo em instantes.', requestId: '' } });
  });
});

describe('BFF e o endereço do cliente (L-81)', () => {
  it('cabeçalhos de IP e de chave escritos pelo navegador não chegam à API', async () => {
    vi.stubEnv('TRUST_PROXY', 'true');
    vi.stubEnv('WEB_SHARED_SECRET', 's'.repeat(32));
    const res = await GET(req('GET', {
      'sec-fetch-site': 'same-origin', 'x-forwarded-for': '1.1.1.1, 203.0.113.7', 'x-evo-client-ip': '9.9.9.9', 'x-evo-web-key': 'forjada',
    }), ctx(['athletes']));
    expect(seen!.get('x-evo-client-ip')).toBe('203.0.113.7');
    expect(seen!.get('x-evo-web-key')).toBe('s'.repeat(32));
    expect(JSON.stringify([...res.headers]) + await res.text()).not.toContain('s'.repeat(32));
  });
});

// ---- meals (HIST-ET-023): foto pelo link assinado (rota 90) ----
describe('BFF e a foto pelo link assinado (rota 90)', () => {
  const same = { 'sec-fetch-site': 'same-origin' };
  const PHOTO = '0190a000-0000-7000-8000-000002310001';
  const qs = `exp=1999999999&u=${PHOTO}.${PHOTO}&sig=${'a'.repeat(64)}`;
  const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0xff, 0xd9]);
  beforeEach(() => {
    server.use(http.get(`${API}/v1/photos/:id/content`, ({ request }) => {
      seen = request.headers; seenUrl = request.url;
      return new HttpResponse(JPEG, { status: 200, headers: { 'content-type': 'image/jpeg', 'cache-control': 'private, no-store', 'x-content-type-options': 'nosniff' } });
    }));
  });
  it('não manda o token da sessão para a rota 90 e repassa o caminho e a consulta assinada', async () => {
    const res = await GET(req('GET', same, undefined, `http://localhost:4311/bff/photos/${PHOTO}/content?${qs}`), ctx(['photos', PHOTO, 'content']));
    expect(res.status).toBe(200);
    expect(seen!.has('authorization')).toBe(false);
    expect(seenUrl).toBe(`${API}/v1/photos/${PHOTO}/content?${qs}`);
  });
  it('repassa os bytes da imagem, o tipo image/jpeg e nosniff, sem cache', async () => {
    const res = await GET(req('GET', same, undefined, `http://localhost:4311/bff/photos/${PHOTO}/content?${qs}`), ctx(['photos', PHOTO, 'content']));
    expect(res.headers.get('content-type')).toBe('image/jpeg');
    expect(res.headers.get('x-content-type-options')).toBe('nosniff');
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(new Uint8Array(await res.arrayBuffer())).toEqual(JPEG);
  });
  it('sem cookie a foto também responde 401 e não chega à API', async () => {
    session.token = null;
    const res = await GET(req('GET', same, undefined, `http://localhost:4311/bff/photos/${PHOTO}/content?${qs}`), ctx(['photos', PHOTO, 'content']));
    expect(res.status).toBe(401);
    expect(seen).toBeNull();
  });
  it('o pedido do link (rota 89) e as outras rotas de foto continuam com Authorization', async () => {
    await GET(req('GET', same), ctx(['photos', PHOTO, 'link']));
    expect(seen!.get('authorization')).toBe('Bearer tok-secreto');
    await DELETE(req('DELETE', { ...same, 'content-type': 'application/json' }, '{}'), ctx(['photos', PHOTO, 'content']));
    expect(seen!.get('authorization')).toBe('Bearer tok-secreto');
  });
});

// ---- auditoria final: tempo limite e redirecionamento da API ----
describe('BFF com API que não responde ou redireciona', () => {
  const same = { 'sec-fetch-site': 'same-origin' };
  const realTimeout = AbortSignal.timeout.bind(AbortSignal);
  it('API parada: corta no tempo limite e responde 504 no formato de erro do BFF', async () => {
    const asked: number[] = [];
    vi.spyOn(AbortSignal, 'timeout').mockImplementation((ms: number) => { asked.push(ms); return realTimeout(50); }); // 30 s viram 50 ms no teste
    server.use(http.all(`${API}/v1/*`, () => new Promise<never>(() => {}))); // nunca responde
    const res = await GET(req('GET', same), ctx(['athletes']));
    expect(asked).toEqual([30_000]);
    expect(res.status).toBe(504);
    expect(await res.json()).toEqual({ error: { code: 'UPSTREAM_TIMEOUT', message: 'O sistema demorou para responder. Tente de novo em instantes.', requestId: '' } });
  });
  it('exportação e PDF ganham tempo limite maior; o resto fica em 30 s', async () => {
    const asked: number[] = [];
    vi.spyOn(AbortSignal, 'timeout').mockImplementation((ms: number) => { asked.push(ms); return realTimeout(ms); });
    const W = '0190a000-0000-7000-8000-b0d000000001';
    for (const path of [['audit', 'export.csv'], ['wods', W, 'pdf'], ['week-versions', W, 'pdf'], ['me', 'exports', W, 'download'], ['athletes'], ['wods', W], ['audit']])
      await GET(req('GET', same), ctx(path));
    expect(asked).toEqual([120_000, 120_000, 120_000, 120_000, 30_000, 30_000, 30_000]);
  });
  it('redirecionamento da API não é seguido: responde 502 e o token não vai ao outro endereço', async () => {
    let followed = false;
    server.use(
      http.all(`${API}/v1/*`, () => new HttpResponse(null, { status: 302, headers: { location: 'http://outro.test/roubo' } })),
      http.all('http://outro.test/*', () => { followed = true; return HttpResponse.json({ ok: true }); }),
    );
    const res = await GET(req('GET', same), ctx(['athletes']));
    expect(res.status).toBe(502);
    expect(followed).toBe(false);
  });
});
