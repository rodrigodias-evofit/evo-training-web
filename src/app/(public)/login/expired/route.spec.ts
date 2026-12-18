import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const jar = vi.hoisted(() => ({ set: vi.fn(), get: vi.fn(), delete: vi.fn() }));
vi.mock('next/headers', () => ({ cookies: async () => jar }));

import { GET } from './route';

const call = (qs: string, site?: string) =>
  GET(new NextRequest(`http://localhost:4311/login/expired${qs}`, { headers: site ? { 'sec-fetch-site': site } : {} }));
beforeEach(() => jar.delete.mockReset());

describe('/login/expired', () => {
  it('apaga o cookie e leva ao /login com o motivo (revogada)', async () => {
    const res = await call('?motivo=revogada', 'same-origin');
    expect(jar.delete).toHaveBeenCalledWith(expect.objectContaining({ name: 'evo_session', path: '/' }));
    expect(new URL(res.headers.get('location')!).pathname + new URL(res.headers.get('location')!).search).toBe('/login?motivo=revogada');
  });
  it('motivo desconhecido vira "expirada"; o destino é sempre /login (sem laço)', async () => {
    const res = await call('?motivo=<script>');
    expect(res.headers.get('location')).toBe('http://localhost:4311/login?motivo=expirada');
  });
  it('pedido de outro site não apaga o cookie', async () => {
    await call('?motivo=revogada', 'cross-site');
    expect(jar.delete).not.toHaveBeenCalled();
  });
  it('pedido sem sec-fetch-site ou de site irmão não apaga o cookie, mas leva ao /login', async () => {
    for (const site of [undefined, 'same-site', 'qualquer']) {
      const res = await call('?motivo=revogada', site);
      expect(res.headers.get('location')).toBe('http://localhost:4311/login?motivo=revogada');
    }
    expect(jar.delete).not.toHaveBeenCalled();
  });
  it('navegação do próprio site (same-origin) e da barra de endereço (none) apagam o cookie', async () => {
    for (const site of ['same-origin', 'none']) {
      jar.delete.mockReset();
      await call('?motivo=expirada', site);
      expect(jar.delete).toHaveBeenCalledWith(expect.objectContaining({ name: 'evo_session', path: '/' }));
    }
  });
});
