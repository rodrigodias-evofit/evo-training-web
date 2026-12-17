import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { server } from '@/test/msw';
import { nav } from './load-state';

const router = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => router }));

import { TermsScreen } from './terms-screen';

const TERMS = 'http://localhost:3000/bff/me/terms';
const ACCEPT = 'http://localhost:3000/bff/me/terms-acceptances';
const doc = (docKind: 'terms' | 'privacy', accepted = false) => ({
  docKind, version: 1, bodyPt: docKind === 'terms' ? 'Texto dos termos <b>não é HTML</b>.' : 'Texto da privacidade.',
  publishedAt: '2026-12-01T12:00:00.000Z', accepted, acceptedAt: accepted ? '2026-12-02T12:00:00.000Z' : null,
});
const apiError = (code: string, status: number) => HttpResponse.json({ error: { code, message: 'x', details: [], requestId: 'r', retryAfterSec: null } }, { status });

beforeEach(() => { router.push.mockReset(); router.refresh.mockReset(); vi.spyOn(nav, 'goTo').mockImplementation(() => {}); });

describe('/privacy/terms', () => {
  it('mostra cada documento pendente como texto, uma caixa por documento e "Continuar" inativo até marcar todas', async () => {
    server.use(http.get(TERMS, () => HttpResponse.json({ documents: [doc('terms'), doc('privacy')] })));
    render(<TermsScreen />);
    expect(await screen.findByText('Texto dos termos <b>não é HTML</b>.')).toBeInTheDocument();
    const boxes = screen.getAllByRole('checkbox');
    expect(boxes).toHaveLength(2);
    const go = screen.getByRole('button', { name: 'Continuar' });
    expect(go).toBeDisabled();
    fireEvent.click(boxes[0]!);
    expect(go).toBeDisabled();
    fireEvent.click(boxes[1]!);
    expect(go).toBeEnabled();
  });
  it('só mostra o que está pendente; ao continuar envia um aceite por documento e vai a /athletes', async () => {
    const sent: unknown[] = [];
    server.use(
      http.get(TERMS, () => HttpResponse.json({ documents: [doc('terms'), doc('privacy', true)] })),
      http.post(ACCEPT, async ({ request }) => { sent.push(await request.json()); return new HttpResponse(null, { status: 204 }); }),
    );
    render(<TermsScreen />);
    fireEvent.click(await screen.findByRole('checkbox'));
    expect(screen.getAllByRole('checkbox')).toHaveLength(1);
    fireEvent.click(screen.getByRole('button', { name: 'Continuar' }));
    await waitFor(() => expect(router.push).toHaveBeenCalledWith('/athletes'));
    expect(sent).toEqual([{ docKind: 'terms', version: 1 }]);
  });
  it('422 (versão mudou) recarrega os documentos e avisa', async () => {
    let n = 0;
    server.use(
      http.get(TERMS, () => { n += 1; return HttpResponse.json({ documents: [doc('terms')] }); }),
      http.post(ACCEPT, () => apiError('VALIDATION_FAILED', 422)),
    );
    render(<TermsScreen />);
    fireEvent.click(await screen.findByRole('checkbox'));
    fireEvent.click(screen.getByRole('button', { name: 'Continuar' }));
    expect(await screen.findByText(/Os documentos mudaram/)).toBeInTheDocument();
    expect(n).toBe(2);
    expect(router.push).not.toHaveBeenCalled();
  });
  it('falha ao salvar mostra alerta e não navega', async () => {
    server.use(http.get(TERMS, () => HttpResponse.json({ documents: [doc('terms')] })), http.post(ACCEPT, () => apiError('INTERNAL', 500)));
    render(<TermsScreen />);
    fireEvent.click(await screen.findByRole('checkbox'));
    fireEvent.click(screen.getByRole('button', { name: 'Continuar' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Não foi possível registrar o aceite');
    expect(router.push).not.toHaveBeenCalled();
  });
  it('nada pendente: vazio com link para o sistema', async () => {
    server.use(http.get(TERMS, () => HttpResponse.json({ documents: [doc('terms', true), doc('privacy', true)] })));
    render(<TermsScreen />);
    expect(await screen.findByText('Você já aceitou os documentos vigentes.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Ir para o sistema' })).toHaveAttribute('href', '/athletes');
  });
  it('erro, sem internet, sem permissão e sessão revogada', async () => {
    server.use(http.get(TERMS, () => apiError('INTERNAL', 500)));
    const a = render(<TermsScreen />);
    expect(await screen.findByRole('alert')).toHaveTextContent('Não foi possível concluir');
    a.unmount();
    server.use(http.get(TERMS, () => apiError('FORBIDDEN', 403)));
    const b = render(<TermsScreen />);
    expect(await screen.findByText('Você não tem acesso a esta tela.')).toBeInTheDocument();
    b.unmount();
    server.use(http.get(TERMS, () => apiError('AUTH_SESSION_REVOKED', 401)));
    const c = render(<TermsScreen />);
    expect(await screen.findByText('Sua sessão foi encerrada.')).toBeInTheDocument();
    c.unmount();
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    server.use(http.get(TERMS, () => HttpResponse.error()));
    render(<TermsScreen />);
    expect(await screen.findByText('Você está sem internet.')).toBeInTheDocument();
  });
});
