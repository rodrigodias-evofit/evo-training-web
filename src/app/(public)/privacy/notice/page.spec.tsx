import { render, screen, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import type { ReactElement } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { server } from '@/test/msw';

vi.mock('next/headers', () => ({
  cookies: async () => ({ get: () => ({ value: 'tok-da-sessao' }), set: vi.fn(), delete: vi.fn() }), // há sessão aberta
  headers: async () => new Headers(),
}));

import PrivacyNoticePage from './page';
import { formatNoticeDate, loadNotice, type Notice } from '@/features/privacy-notice';

const API = 'http://api.test';
const NOTICE: Notice = {
  version: '2026-12-01', updatedAt: '2026-12-01',
  contact: { name: 'Encarregada Exemplo', email: 'privacidade@exemplo.test' },
  sections: [{ title: 'Seus direitos', body: 'Você pode pedir uma cópia dos dados.\nE a exclusão da conta.' }],
  consents: [
    { kind: 'health', label: 'Saúde', description: 'Dor e lesão no treino.' },
    { kind: 'bodyfat', label: 'Gordura corporal', description: 'Estimativa de gordura.' },
  ],
};
let seen: Headers | null = null;
beforeEach(() => {
  vi.stubEnv('API_BASE_URL', API);
  seen = null;
  server.use(http.get(`${API}/v1/privacy/notice`, ({ request }) => { seen = request.headers; return HttpResponse.json(NOTICE); }));
});
const page = async () => render((await PrivacyNoticePage()) as ReactElement);

describe('aviso de privacidade público (rota 103)', () => {
  it('lê a rota pública sem Authorization, mesmo com sessão aberta', async () => {
    expect(await loadNotice()).toEqual(NOTICE);
    expect(seen).not.toBeNull();
    expect(seen!.has('authorization')).toBe(false);
  });
  it('mostra o nome e o e-mail do encarregado, a versão, as seções e as autorizações', async () => {
    await page();
    expect(screen.getByRole('heading', { level: 1, name: 'Aviso de privacidade' })).toBeInTheDocument();
    expect(screen.getByText('Versão 2026-12-01, de 01/12/2026.')).toBeInTheDocument();
    const contact = screen.getByRole('region', { name: 'Encarregado pelo tratamento de dados' });
    expect(within(contact).getByText('Encarregada Exemplo')).toBeInTheDocument();
    expect(within(contact).getByRole('link', { name: 'privacidade@exemplo.test' })).toHaveAttribute('href', 'mailto:privacidade@exemplo.test');
    expect(screen.getByRole('heading', { name: 'Seus direitos' })).toBeInTheDocument();
    expect(screen.getByText(/Você pode pedir uma cópia dos dados\./)).toBeInTheDocument();
    expect(screen.getByText('Gordura corporal')).toBeInTheDocument();
  });
  it('a data do contrato (sem hora) não muda de dia pelo fuso', () => {
    expect(formatNoticeDate('2026-12-01')).toBe('01/12/2026');
    expect(formatNoticeDate('2027-01-31')).toBe('31/01/2027');
  });
  it('API fora do ar ou com erro: aviso claro com "Tentar de novo", sem quebrar a página', async () => {
    server.use(http.get(`${API}/v1/privacy/notice`, () => HttpResponse.error()));
    const a = await page();
    expect(screen.getByRole('alert')).toHaveTextContent('Não foi possível carregar o aviso de privacidade.');
    expect(screen.getByRole('link', { name: 'Tentar de novo' })).toHaveAttribute('href', '/privacy/notice');
    a.unmount();
    server.use(http.get(`${API}/v1/privacy/notice`, () => HttpResponse.json({ error: { code: 'INTERNAL', message: 'x', details: [], requestId: 'r', retryAfterSec: null } }, { status: 500 })));
    await page();
    expect(screen.getByRole('alert')).toBeInTheDocument();
  });
});
