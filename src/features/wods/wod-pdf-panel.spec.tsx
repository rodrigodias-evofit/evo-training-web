import { act, fireEvent, render, screen } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { server } from '@/test/msw';
import { WodPdfPanel } from './wod-pdf-panel';

// HIST-ET-022, critério 21: painel do PDF do WOD na web.
const B = 'http://localhost:3000/bff';
const WOD = '0190a000-0000-7000-8000-b0d000000001';
const ART = '0190a000-0000-7000-8000-0000000b0901';
const WOD_TIP = 'Corte um movimento ou reduza os blocos.';
const apiError = (code: string, status: number) => HttpResponse.json({ error: { code, message: 'x', details: [], requestId: 'r', retryAfterSec: null } }, { status });
const meta = (over: Record<string, unknown> = {}) => ({
  artifactId: ART, status: 'ready', fileName: 'WOD_Treino_de_sexta.pdf', pages: 1, bytes: 1000, generatedAt: '2026-12-17T12:00:00.000Z',
  failureCode: null, problems: [], ...over,
});
const notReady = (status: string, over: Record<string, unknown> = {}) => meta({ status, fileName: null, pages: null, bytes: null, generatedAt: null, ...over });
// A sugestão vem da API (QA_SUGGESTIONS('wod')): o WOD tem uma página só e nunca se divide em partes.
const qaFailed = () => notReady('qa_failed', {
  failureCode: 'PDF_QA_FAILED', problems: [{ code: 'LINES_OVER_LIMIT', page: 1, detail: '14 linhas; o máximo é 13', suggestion: WOD_TIP }],
});

afterEach(() => { vi.useRealTimers(); });

/** Serve as respostas da rota 81 com meta=1, em ordem; a última se repete. */
function serveMeta(...bodies: Array<Record<string, unknown> | Response>) {
  const calls = { n: 0 };
  server.use(http.get(`${B}/wods/${WOD}/pdf`, ({ request }) => {
    expect(new URL(request.url).searchParams.get('meta')).toBe('1');
    const b = bodies[Math.min(calls.n, bodies.length - 1)]!;
    calls.n += 1;
    return b instanceof Response ? b.clone() : HttpResponse.json(b);
  }));
  return calls;
}
const download = () => screen.queryByRole('link', { name: 'Baixar' });
const regenerate = () => screen.queryByRole('button', { name: 'Regerar' });

describe('WodPdfPanel: os cinco estados do artefato', () => {
  it('pending: "Gerando o PDF...", sem "Baixar", com "Regerar"', async () => {
    serveMeta(notReady('pending'));
    render(<WodPdfPanel wodId={WOD} />);
    expect(await screen.findByText('Gerando o PDF...')).toBeInTheDocument();
    expect(download()).toBeNull();
    expect(regenerate()).toBeInTheDocument();
  });
  it('rendering: "Gerando o PDF...", sem "Baixar", com "Regerar"', async () => {
    serveMeta(notReady('rendering'));
    render(<WodPdfPanel wodId={WOD} />);
    expect(await screen.findByText('Gerando o PDF...')).toBeInTheDocument();
    expect(download()).toBeNull();
    expect(regenerate()).toBeInTheDocument();
  });
  it('ready: nome do arquivo, uma página, "Baixar" com o endereço do intermediário e sem "Regerar"', async () => {
    serveMeta(meta());
    render(<WodPdfPanel wodId={WOD} />);
    expect(await screen.findByText('PDF pronto: WOD_Treino_de_sexta.pdf (1 página)')).toBeInTheDocument();
    expect(download()).toHaveAttribute('href', `/bff/wods/${WOD}/pdf`);
    expect(download()).toHaveAttribute('download', 'WOD_Treino_de_sexta.pdf');
    expect(regenerate()).toBeNull();
  });
  it('qa_failed: a sugestão do WOD, nunca "Parte 1 e Parte 2", o WOD continua publicado, sem "Baixar" e com "Regerar"', async () => {
    serveMeta(qaFailed());
    const { container } = render(<WodPdfPanel wodId={WOD} />);
    expect(await screen.findByText('O PDF não passou na checagem de qualidade.')).toBeInTheDocument();
    expect(screen.getByText(WOD_TIP)).toBeInTheDocument();
    expect(container.textContent).not.toMatch(/Parte 1|Parte 2/);
    expect(container.textContent).not.toContain('LINES_OVER_LIMIT');
    expect(screen.getByText('O WOD continua publicado. Para corrigir, duplique o WOD como rascunho, ajuste e publique de novo.')).toBeInTheDocument();
    expect(download()).toBeNull();
    expect(regenerate()).toBeInTheDocument();
  });
  it('failed: texto de falha, sem "Baixar", com "Regerar"', async () => {
    serveMeta(notReady('failed', { failureCode: 'PDF_RENDER_FAILED' }));
    render(<WodPdfPanel wodId={WOD} />);
    expect(await screen.findByText('Não foi possível gerar o PDF. O WOD continua publicado.')).toBeInTheDocument();
    expect(download()).toBeNull();
    expect(regenerate()).toBeInTheDocument();
  });
  it('sem artefato: "Gerar PDF" pede com Idempotency-Key e passa a esperar', async () => {
    const calls = serveMeta(notReady('none', { artifactId: null }), notReady('pending'));
    let key: string | null = null;
    server.use(http.post(`${B}/wods/${WOD}/pdf`, ({ request }) => { key = request.headers.get('idempotency-key'); return HttpResponse.json({ artifactId: ART, status: 'pending' }, { status: 202 }); }));
    render(<WodPdfPanel wodId={WOD} />);
    expect(await screen.findByText('O PDF deste WOD ainda não foi pedido.')).toBeInTheDocument();
    expect(download()).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Gerar PDF' }));
    expect(await screen.findByText('Gerando o PDF...')).toBeInTheDocument();
    expect(key).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/);
    expect(calls.n).toBe(2);
  });
});

describe('WodPdfPanel: regerar e consulta', () => {
  it('"Regerar" em failed pede de novo (rota 82) e a consulta de 3 s para no estado final', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const calls = serveMeta(notReady('failed'), notReady('pending'), meta());
    let posts = 0;
    server.use(http.post(`${B}/wods/${WOD}/pdf`, () => { posts += 1; return HttpResponse.json({ artifactId: ART, status: 'pending' }, { status: 202 }); }));
    render(<WodPdfPanel wodId={WOD} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Regerar' }));
    expect(await screen.findByText('Gerando o PDF...')).toBeInTheDocument();
    expect(posts).toBe(1);
    await act(async () => { await vi.advanceTimersByTimeAsync(3_100); });
    expect(await screen.findByText('PDF pronto: WOD_Treino_de_sexta.pdf (1 página)')).toBeInTheDocument();
    const done = calls.n;
    await act(async () => { await vi.advanceTimersByTimeAsync(30_000); });
    expect(calls.n).toBe(done);
  });
  it('regerar WOD que não está publicado mostra o motivo (409 CONFLICT)', async () => {
    serveMeta(notReady('failed'));
    server.use(http.post(`${B}/wods/${WOD}/pdf`, () => apiError('CONFLICT', 409)));
    render(<WodPdfPanel wodId={WOD} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Regerar' }));
    expect(await screen.findByText('Só o WOD publicado tem PDF.')).toBeInTheDocument();
  });
  it('erro ao ler o estado: alerta e "Tentar de novo"', async () => {
    const calls = serveMeta(apiError('INTERNAL', 500), meta());
    render(<WodPdfPanel wodId={WOD} />);
    expect(await screen.findByText('Não foi possível concluir. Tente de novo.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }));
    expect(await screen.findByText(/PDF pronto/)).toBeInTheDocument();
    expect(calls.n).toBe(2);
  });
  it('sem permissão: 403', async () => {
    serveMeta(apiError('FORBIDDEN', 403));
    render(<WodPdfPanel wodId={WOD} />);
    expect(await screen.findByText('Você não tem acesso a esta tela.')).toBeInTheDocument();
  });
});
