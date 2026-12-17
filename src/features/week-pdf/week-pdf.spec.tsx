import { act, fireEvent, render, screen } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { nav } from '@/features/auth';
import { server } from '@/test/msw';
import { PdfPanel } from './PdfPanel';

const B = 'http://localhost:3000/bff';
const VID = '0190a000-0000-7000-8000-0000000a0001';
const NEW_ID = '0190a000-0000-7000-8000-0000000a0002';
const ART = '0190a000-0000-7000-8000-0000000b0001';
const apiError = (code: string, status: number) => HttpResponse.json({ error: { code, message: 'x', details: [], requestId: 'r', retryAfterSec: null } }, { status });
const meta = (over: Record<string, unknown> = {}) => ({
  artifactId: ART, status: 'ready', fileName: 'Aluno_Exemplo_Sem_3.pdf', pages: 10, bytes: 1000, generatedAt: '2026-12-17T12:00:00.000Z',
  failureCode: null, problems: [], deliveredAt: null, ...over,
});
const none = () => meta({ artifactId: null, status: 'none', fileName: null, pages: null, bytes: null, generatedAt: null });
const working = (s: 'pending' | 'rendering' = 'pending') => meta({ status: s, fileName: null, pages: null, bytes: null, generatedAt: null });
const qaFailed = () => meta({
  status: 'qa_failed', fileName: null, pages: null, bytes: null, generatedAt: null, failureCode: 'PDF_QA_FAILED',
  problems: [{ code: 'LINES_OVER_LIMIT', page: 3, detail: '17 linhas; o máximo é 13', suggestion: 'O dia tem mais de 13 linhas. Corte um acessório ou divida o dia em Parte 1 e Parte 2.' }],
});

let goTo: ReturnType<typeof vi.spyOn>;
beforeEach(() => { goTo = vi.spyOn(nav, 'goTo').mockImplementation(() => {}); });
afterEach(() => { vi.useRealTimers(); });

/** Serve as respostas da rota 60 em ordem; a última se repete. Conta as consultas. */
function serveMeta(...bodies: Array<Record<string, unknown> | Response>) {
  const calls = { n: 0 };
  server.use(http.get(`${B}/week-versions/${VID}/pdf`, ({ request }) => {
    expect(new URL(request.url).searchParams.get('meta')).toBe('1');
    const b = bodies[Math.min(calls.n, bodies.length - 1)]!;
    calls.n += 1;
    return b instanceof Response ? b.clone() : HttpResponse.json(b);
  }));
  return calls;
}
const tick = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });

describe('PdfPanel: os cinco estados do PDF', () => {
  it('sem artefato: "O PDF ainda não foi pedido." e "Gerar PDF" pede com Idempotency-Key e passa a esperar', async () => {
    const calls = serveMeta(none(), working());
    let key: string | null = null;
    server.use(http.post(`${B}/week-versions/${VID}/pdf`, ({ request }) => { key = request.headers.get('idempotency-key'); return HttpResponse.json({ artifactId: ART, status: 'pending' }, { status: 202 }); }));
    render(<PdfPanel versionId={VID} />);
    expect(screen.getAllByRole('status')[0]).toHaveTextContent('Carregando…');
    expect(await screen.findByText('O PDF ainda não foi pedido.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Gerar PDF' }));
    expect(await screen.findByText('Gerando o PDF...')).toBeInTheDocument();
    expect(key).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/);
    expect(calls.n).toBe(2);
  });
  it('pending e rendering: "Gerando o PDF..." sem botão de baixar', async () => {
    serveMeta(working('rendering'));
    render(<PdfPanel versionId={VID} />);
    expect(await screen.findByText('Gerando o PDF...')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Baixar PDF' })).toBeNull();
  });
  it('ready: nome e páginas, link de download com o nome do arquivo e "Gerar de novo"', async () => {
    serveMeta(meta());
    render(<PdfPanel versionId={VID} />);
    expect(await screen.findByText('PDF pronto: Aluno_Exemplo_Sem_3.pdf (10 páginas)')).toBeInTheDocument();
    const link = screen.getByRole('link', { name: 'Baixar PDF' });
    expect(link).toHaveAttribute('href', `/bff/week-versions/${VID}/pdf`);
    expect(link).toHaveAttribute('download', 'Aluno_Exemplo_Sem_3.pdf');
    expect(screen.getByRole('button', { name: 'Gerar de novo' })).toBeInTheDocument();
  });
  it('qa_failed: mostra a sugestão de cada problema, o aviso e "Criar nova versão" abre a revisão do rascunho novo', async () => {
    serveMeta(qaFailed());
    let key: string | null = null;
    server.use(http.post(`${B}/week-versions/${VID}/new-version`, ({ request }) => {
      key = request.headers.get('idempotency-key');
      return HttpResponse.json({ weekId: ART, versionId: NEW_ID, versionNo: 2, revision: 1, state: 'draft' }, { status: 201 });
    }));
    const { container } = render(<PdfPanel versionId={VID} />);
    expect(await screen.findByText('O PDF não passou na checagem de qualidade.')).toBeInTheDocument();
    expect(screen.getByText(/divida o dia em Parte 1 e Parte 2/)).toBeInTheDocument();
    expect(screen.getByText('17 linhas; o máximo é 13')).toBeInTheDocument();
    expect(screen.getByText('Página 3')).toBeInTheDocument();
    expect(screen.getByText('A semana continua publicada. Para corrigir, crie uma nova versão e aprove de novo.')).toBeInTheDocument();
    expect(container.textContent).not.toContain('LINES_OVER_LIMIT');
    fireEvent.click(screen.getByRole('button', { name: 'Criar nova versão' }));
    await vi.waitFor(() => expect(goTo).toHaveBeenCalledWith(`/weeks/${NEW_ID}`));
    expect(key).toBeTruthy();
  });
  it('qa_failed na página da semana (ownNewVersion falso): orienta sem um segundo botão "Criar nova versão" (L-115)', async () => {
    serveMeta(qaFailed());
    render(<PdfPanel versionId={VID} ownNewVersion={false} />);
    expect(await screen.findByText('O PDF não passou na checagem de qualidade.')).toBeInTheDocument();
    expect(screen.getByText(/Use o botão "Criar nova versão" desta página/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Criar nova versão' })).toBeNull();
  });
  it('qa_failed: se já existe versão aberta, mostra o motivo e fica na tela', async () => {
    serveMeta(qaFailed());
    server.use(http.post(`${B}/week-versions/${VID}/new-version`, () => apiError('WEEK_OPEN_VERSION_EXISTS', 409)));
    render(<PdfPanel versionId={VID} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Criar nova versão' }));
    expect(await screen.findByText('Esta semana já tem uma versão em edição ou em revisão. Abra essa versão para continuar.')).toBeInTheDocument();
    expect(goTo).not.toHaveBeenCalled();
  });
  it('failed: "Não foi possível gerar o PDF. A semana continua publicada." e "Gerar de novo"', async () => {
    serveMeta(meta({ status: 'failed', fileName: null, pages: null, bytes: null, generatedAt: null, failureCode: 'PDF_RENDER_FAILED' }));
    render(<PdfPanel versionId={VID} />);
    expect(await screen.findByText('Não foi possível gerar o PDF. A semana continua publicada.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Gerar de novo' })).toBeInTheDocument();
  });
  it('pedir o PDF de versão não publicada mostra o motivo', async () => {
    serveMeta(none());
    server.use(http.post(`${B}/week-versions/${VID}/pdf`, () => apiError('WEEK_NOT_PUBLISHED', 409)));
    render(<PdfPanel versionId={VID} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Gerar PDF' }));
    expect(await screen.findByText('Só a semana publicada tem PDF.')).toBeInTheDocument();
  });
});

describe('PdfPanel: consulta de 3 em 3 segundos', () => {
  it('consulta a cada 3 s enquanto espera e PARA no estado final', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const calls = serveMeta(working(), working('rendering'), meta());
    render(<PdfPanel versionId={VID} />);
    expect(await screen.findByText('Gerando o PDF...')).toBeInTheDocument();
    expect(calls.n).toBe(1);
    await tick(2_900);
    expect(calls.n).toBe(1); // ainda não passou 3 s
    await tick(200);
    await vi.waitFor(() => expect(calls.n).toBe(2));
    await tick(3_000);
    expect(await screen.findByText('PDF pronto: Aluno_Exemplo_Sem_3.pdf (10 páginas)')).toBeInTheDocument();
    expect(calls.n).toBe(3);
    await tick(60_000);
    expect(calls.n).toBe(3); // o estado é final: nenhuma consulta nova
  });
  it('uma consulta que falha no meio da espera não apaga a tela e a espera continua', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const calls = serveMeta(working(), apiError('INTERNAL', 500), meta());
    render(<PdfPanel versionId={VID} />);
    expect(await screen.findByText('Gerando o PDF...')).toBeInTheDocument();
    await tick(3_100);
    await vi.waitFor(() => expect(calls.n).toBe(2));
    expect(screen.getByText('Gerando o PDF...')).toBeInTheDocument();
    await tick(3_100);
    expect(await screen.findByText(/PDF pronto/)).toBeInTheDocument();
  });
  it('depois de 30 s de espera avisa que está demorando', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    serveMeta(working());
    render(<PdfPanel versionId={VID} />);
    expect(await screen.findByText('Gerando o PDF...')).toBeInTheDocument();
    expect(screen.queryByText(/Está demorando/)).toBeNull();
    await tick(31_000);
    expect(await screen.findByText('Está demorando. Você já pode seguir; o aluno vê a semana mesmo sem o PDF.')).toBeInTheDocument();
  });
  it('sai da tela: a consulta para', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const calls = serveMeta(working());
    const { unmount } = render(<PdfPanel versionId={VID} />);
    expect(await screen.findByText('Gerando o PDF...')).toBeInTheDocument();
    unmount();
    const before = calls.n;
    await tick(30_000);
    expect(calls.n).toBe(before);
  });
});

describe('PdfPanel: estados de tela', () => {
  it('erro: 500 mostra o alerta e "Tentar de novo" carrega o painel', async () => {
    const calls = serveMeta(apiError('INTERNAL', 500), meta());
    render(<PdfPanel versionId={VID} />);
    expect(await screen.findByText('Não foi possível concluir. Tente de novo.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }));
    expect(await screen.findByText(/PDF pronto/)).toBeInTheDocument();
    expect(calls.n).toBe(2);
  });
  it('sem internet', async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    server.use(http.get(`${B}/week-versions/${VID}/pdf`, () => HttpResponse.error()));
    render(<PdfPanel versionId={VID} />);
    expect(await screen.findByText('Você está sem internet.')).toBeInTheDocument();
  });
  it('sem permissão: 403', async () => {
    serveMeta(apiError('FORBIDDEN', 403));
    render(<PdfPanel versionId={VID} />);
    expect(await screen.findByText('Você não tem acesso a esta tela.')).toBeInTheDocument();
  });
  it('versão que não é do treinador: 404 vira o erro genérico, sem ler o corpo', async () => {
    serveMeta(apiError('NOT_FOUND', 404));
    render(<PdfPanel versionId={VID} />);
    expect(await screen.findByText('Não foi possível concluir. Tente de novo.')).toBeInTheDocument();
  });
  it('sessão revogada: 401 leva ao login com o motivo', async () => {
    serveMeta(apiError('AUTH_SESSION_REVOKED', 401));
    render(<PdfPanel versionId={VID} />);
    expect(await screen.findByText('Sua sessão foi encerrada.')).toBeInTheDocument();
    expect(goTo).toHaveBeenCalledWith('/login/expired?motivo=revogada');
  });
});
