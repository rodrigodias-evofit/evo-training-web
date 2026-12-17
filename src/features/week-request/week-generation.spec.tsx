import { act, fireEvent, render, screen } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { nav } from '@/features/auth';
import { server } from '@/test/msw';
import { WeekVersionScreen } from './WeekVersionScreen';
import { apiError, ATHLETE, B, done, UUID, version, VERSION } from './test-fixtures';

vi.mock('next/link', () => ({ default: ({ href, children, ...p }: { href: string; children: React.ReactNode }) => <a href={href} {...p}>{children}</a> }));
vi.mock('@/features/week-approval', () => ({ PublishedBanner: () => <p>Banner publicada</p>, NewVersionButton: () => <button type="button">Criar nova versão</button> }));

const Review = ({ versionId }: { versionId: string }) => <p>Revisão da versão {versionId}</p>;
let goTo: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  goTo = vi.spyOn(nav, 'goTo').mockImplementation(() => {});
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
});
afterEach(() => {
  vi.useRealTimers();
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' });
});

const advance = async (ms: number) => { await act(async () => { await vi.advanceTimersByTimeAsync(ms); }); };
const settle = async () => { await advance(0); await advance(0); };
/** Como `waitFor`, mas avança os relógios falsos (o `waitFor` do Testing Library não enxerga os relógios do Vitest). */
async function until(check: () => void) {
  for (let i = 0; i < 60; i += 1) {
    try { check(); return; } catch { await advance(50); }
  }
  check();
}
const ui = () => <WeekVersionScreen versionId={VERSION} isCoach review={Review} />;
function serve(responses: (n: number) => Record<string, unknown>) {
  const state = { reads: 0 };
  server.use(http.get(`${B}/week-versions/${VERSION}`, () => { const r = responses(state.reads); state.reads += 1; return HttpResponse.json(r); }));
  return state;
}
const hide = (hidden: boolean) => {
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => (hidden ? 'hidden' : 'visible') });
  document.dispatchEvent(new Event('visibilitychange'));
};

describe('espera da IA: consulta de 2 em 2 segundos', () => {
  it('consulta a cada 2 s enquanto gera, mostra o texto de espera e para quando termina', async () => {
    const s = serve((n) => (n < 2 ? version() : done()));
    render(ui());
    await settle();
    expect(screen.getByText('A IA está montando a semana. Isso leva até 90 segundos.')).toBeInTheDocument();
    expect(s.reads).toBe(1);
    await advance(1999);
    expect(s.reads).toBe(1);
    await advance(1);
    await settle();
    expect(s.reads).toBe(2);
    await advance(2000);
    await settle();
    expect(s.reads).toBe(3);
    expect(screen.getByText('Proposta pronta')).toBeInTheDocument();
    expect(screen.getByText(`Revisão da versão ${VERSION}`)).toBeInTheDocument();
    await advance(20_000);
    expect(s.reads).toBe(3); // terminou: nenhuma consulta nova
  });

  it('falha da IA: mostra o motivo, avisa que a semana começou vazia, libera a revisão e para de consultar', async () => {
    const failed = version({ generation: { status: 'failed', failureCode: 'AI_INVALID_OUTPUT', finishedAt: '2026-12-17T12:01:00.000Z' } });
    const s = serve(() => failed);
    render(ui());
    await settle();
    expect(screen.getByText('A resposta da IA não pôde ser usada.')).toBeInTheDocument();
    expect(screen.getByText('A semana começou vazia. Você pode montá-la à mão.')).toBeInTheDocument();
    expect(screen.getByText(`Revisão da versão ${VERSION}`)).toBeInTheDocument();
    await advance(20_000);
    expect(s.reads).toBe(1);
  });

  it('a aba some da tela: para de consultar; ao voltar, consulta na hora e retoma', async () => {
    const s = serve(() => version());
    render(ui());
    await settle();
    await advance(2000);
    await settle();
    expect(s.reads).toBe(2);
    await act(async () => { hide(true); });
    await advance(20_000);
    expect(s.reads).toBe(2);
    await act(async () => { hide(false); });
    await settle();
    expect(s.reads).toBe(3);
    await advance(2000);
    await settle();
    expect(s.reads).toBe(4);
  });

  it('a pessoa sai da tela: nenhuma consulta depois', async () => {
    const s = serve(() => version());
    const { unmount } = render(ui());
    await settle();
    expect(s.reads).toBe(1);
    unmount();
    await advance(20_000);
    expect(s.reads).toBe(1);
  });

  it('voltar à tela com a geração em andamento mostra a espera; já pronta, mostra a proposta', async () => {
    serve(() => version({ generation: { status: 'queued', failureCode: null, finishedAt: null } }));
    const first = render(ui());
    await settle();
    expect(screen.getByText('A IA está montando a semana. Isso leva até 90 segundos.')).toBeInTheDocument();
    first.unmount();
    server.resetHandlers();
    serve(() => done());
    render(ui());
    await settle();
    expect(screen.getByText('Proposta pronta')).toBeInTheDocument();
    expect(screen.queryByText('A IA está montando a semana. Isso leva até 90 segundos.')).not.toBeInTheDocument();
  });

  it('rascunho em branco: "Rascunho pronto" e a revisão, sem espera', async () => {
    serve(() => version({ source: 'manual', generation: null, aiRequestId: null }));
    render(ui());
    await settle();
    expect(screen.getByText('Rascunho pronto')).toBeInTheDocument();
    expect(screen.getByText(`Revisão da versão ${VERSION}`)).toBeInTheDocument(); // a revisão (com o link da aprovação) entra no lugar dela
  });

  it('versão publicada: mostra o banner e "Criar nova versão", sem o link de aprovar', async () => {
    serve(() => version({ state: 'published', generation: null, approvedByName: 'Treinador Exemplo', publishedAt: '2026-12-17T12:00:00.000Z' }));
    render(ui());
    await settle();
    expect(screen.getByText('Banner publicada')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Criar nova versão' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Ir para a aprovação' })).not.toBeInTheDocument();
  });
});

describe('espera da IA: "Montar à mão" (L-104)', () => {
  it('só aparece depois de 10 s; pede confirmação; apagar e criar vazio com a mesma data e intenção', async () => {
    serve(() => version());
    const calls: string[] = [];
    let created: { body: unknown; key: string | null } | null = null;
    server.use(
      http.delete(`${B}/week-versions/${VERSION}`, () => { calls.push('delete'); return new HttpResponse(null, { status: 204 }); }),
      http.post(`${B}/athletes/${ATHLETE}/weeks`, async ({ request }) => {
        calls.push('create');
        created = { body: await request.json(), key: request.headers.get('idempotency-key') };
        return HttpResponse.json({ weekId: '0190a000-0000-7000-8000-0000000b1009', versionId: '0190a000-0000-7000-8000-0000000b0009', aiRequestId: null }, { status: 202 });
      }),
    );
    render(ui());
    await settle();
    expect(screen.queryByRole('button', { name: 'Montar à mão' })).not.toBeInTheDocument();
    await advance(10_000);
    expect(screen.getByText('Está demorando. Você pode esperar ou montar a semana à mão.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Montar à mão' }));
    expect(screen.getByText(/apaga este rascunho e cria outro, vazio/)).toBeInTheDocument();
    expect(calls).toEqual([]); // nada acontece antes da confirmação
    fireEvent.click(screen.getByRole('button', { name: 'Continuar esperando' }));
    expect(screen.queryByText(/apaga este rascunho/)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Montar à mão' }));
    fireEvent.click(screen.getByRole('button', { name: 'Apagar e montar à mão' }));
    await settle();
    await until(() => expect(goTo).toHaveBeenCalledWith('/weeks/0190a000-0000-7000-8000-0000000b0009'));
    expect(calls).toEqual(['delete', 'create']);
    expect(created!.body).toEqual({ startDate: '2026-12-21', intent: 'progredir', startedFrom: 'empty' });
    expect(created!.key).toMatch(UUID);
  });

  it('falha ao criar: não apaga de novo e reenvia a MESMA chave', async () => {
    serve(() => version());
    let deletes = 0;
    const keys: (string | null)[] = [];
    let n = 0;
    server.use(
      http.delete(`${B}/week-versions/${VERSION}`, () => { deletes += 1; return new HttpResponse(null, { status: 204 }); }),
      http.post(`${B}/athletes/${ATHLETE}/weeks`, ({ request }) => {
        keys.push(request.headers.get('idempotency-key'));
        return n++ === 0 ? HttpResponse.error() : HttpResponse.json({ weekId: '0190a000-0000-7000-8000-0000000b1009', versionId: '0190a000-0000-7000-8000-0000000b0009', aiRequestId: null }, { status: 202 });
      }),
    );
    render(ui());
    await settle();
    await advance(10_000);
    fireEvent.click(screen.getByRole('button', { name: 'Montar à mão' }));
    fireEvent.click(screen.getByRole('button', { name: 'Apagar e montar à mão' }));
    await settle();
    await until(() => expect(screen.getByText(/O rascunho antigo foi apagado, mas o novo ainda não foi criado\./)).toBeInTheDocument());
    fireEvent.click(screen.getByRole('button', { name: 'Apagar e montar à mão' }));
    await settle();
    await until(() => expect(goTo).toHaveBeenCalledTimes(1));
    expect(deletes).toBe(1);
    expect(keys).toHaveLength(2);
    expect(keys[1]).toBe(keys[0]);
  });

  it('se o rascunho já foi apagado (404), segue e cria o vazio', async () => {
    serve(() => version());
    let created = 0;
    server.use(
      http.delete(`${B}/week-versions/${VERSION}`, () => apiError('NOT_FOUND', 404)),
      http.post(`${B}/athletes/${ATHLETE}/weeks`, () => { created += 1; return HttpResponse.json({ weekId: '0190a000-0000-7000-8000-0000000b1009', versionId: '0190a000-0000-7000-8000-0000000b0009', aiRequestId: null }, { status: 202 }); }),
    );
    render(ui());
    await settle();
    await advance(10_000);
    fireEvent.click(screen.getByRole('button', { name: 'Montar à mão' }));
    fireEvent.click(screen.getByRole('button', { name: 'Apagar e montar à mão' }));
    await settle();
    await until(() => expect(created).toBe(1));
  });
});
