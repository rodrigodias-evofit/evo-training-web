import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { nav } from '@/features/auth';
import { server } from '@/test/msw';
import { bffPhotoPath } from './api';
import { MealsView, shiftDay, todayIn } from './meals-view';

const B = 'http://localhost:3000/bff';
const ID = (n: number) => `0190a000-0000-7000-8000-00000230${String(n).padStart(4, '0')}`;
const ATHLETE = '0190a000-0000-7000-8000-0000000000d2';
const PHOTO = ID(901);
const SENTINEL = 'refeicao-sentinela-7f3a';
const apiError = (code: string, status: number, details: unknown[] = []) => HttpResponse.json({ error: { code, message: 'x', details, requestId: 'r', retryAfterSec: null } }, { status });
const meal = (n: number, over: Record<string, unknown> = {}) => ({
  id: ID(n), eatenAt: '2026-12-17T15:30:00.000Z', kind: 'lunch', description: `Arroz, feijão e salada ${n}`, kcal: 650, proteinG: 32.5, carbsG: 80, fatG: 18,
  confirmed: true, source: 'manual', photoId: null, rev: 1, analysis: null, ...over,
});
const summary = (items: unknown[], over: Record<string, unknown> = {}) => ({
  date: '2026-12-17', timezone: 'America/Sao_Paulo', totals: { kcal: 1300, proteinG: 65, carbsG: 160.5, fatG: 36 }, confirmedCount: 2, withoutValueCount: 1, items, ...over,
});
const link = (photoId = PHOTO) => ({ url: `/v1/photos/${photoId}/content?exp=1999999999&u=${ATHLETE}.${ATHLETE}&sig=${'b'.repeat(64)}`, expiresAt: '2026-12-17T15:05:00.000Z' });
const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0xff, 0xd9]);
const jpeg = () => new HttpResponse(JPEG, { status: 200, headers: { 'content-type': 'image/jpeg', 'cache-control': 'private, no-store' } });

const days: string[] = [];
const serveDay = (resolver: (date: string) => Response | Promise<Response>) =>
  server.use(http.get(`${B}/athletes/${ATHLETE}/meals/summary`, ({ request }) => {
    const d = new URL(request.url).searchParams.get('date') ?? ''; days.push(d); return resolver(d);
  }));

let created: string[];
let revoked: string[];
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-17T15:00:00.000Z'));
  days.length = 0; created = []; revoked = [];
  vi.spyOn(nav, 'goTo').mockImplementation(() => {});
  let n = 0;
  URL.createObjectURL = vi.fn(() => { const u = `blob:http://localhost:3000/foto-${++n}`; created.push(u); return u; });
  URL.revokeObjectURL = vi.fn((u: string) => { revoked.push(u); });
});
afterEach(() => { vi.useRealTimers(); });

describe('dias e horas no fuso da equipe', () => {
  it('hoje é o dia do fuso, e a troca de dia não passa por fuso', () => {
    expect(todayIn('America/Sao_Paulo', new Date('2026-12-18T02:30:00Z'))).toBe('2026-12-17');
    expect(todayIn('UTC', new Date('2026-12-18T02:30:00Z'))).toBe('2026-12-18');
    expect(todayIn('Fuso/Inexistente', new Date('2026-12-18T02:30:00Z'))).toBe('2026-12-17');
    expect(shiftDay('2026-03-01', -1)).toBe('2026-02-28');
    expect(shiftDay('2026-12-31', 1)).toBe('2027-01-01');
  });
});

describe('Refeições do aluno (treinador)', () => {
  it('pede o dia de hoje e mostra o resumo, os valores, "sem valor", a refeição não confirmada e a hora da equipe', async () => {
    serveDay(() => HttpResponse.json(summary([
      meal(1, { eatenAt: '2026-12-17T10:00:00.000Z', kind: 'breakfast', kcal: null, proteinG: null, carbsG: null, fatG: null }),
      meal(2),
      meal(3, { eatenAt: '2026-12-18T02:30:00.000Z', kind: 'dinner', confirmed: false, source: 'ai' }), // 23h30 em São Paulo
    ])));
    render(<MealsView athleteId={ATHLETE} />);
    const card = (await screen.findByRole('heading', { name: 'Resumo do dia' })).closest('section')!;
    expect(days).toEqual(['2026-12-17']);
    expect(within(card).getByText('1.300')).toBeInTheDocument();
    expect(within(card).getByText('160,5')).toBeInTheDocument();
    expect(within(card).getByText(/2 refeições confirmadas/)).toBeInTheDocument();
    expect(within(card).getByText('1 sem valor')).toBeInTheDocument();
    const items = within(screen.getByRole('list', { name: 'Refeições do dia' })).getAllByRole('listitem');
    expect(items).toHaveLength(3);
    expect(items[0]).toHaveTextContent('Café da manhã às 07:00');
    expect(items[0]).toHaveTextContent('Sem valor');
    expect(items[1]).toHaveTextContent('Almoço às 12:30');
    expect(items[1]).toHaveTextContent('650 kcal · proteína 32,5 g · carboidrato 80 g · gordura 18 g');
    expect(items[2]).toHaveTextContent('Jantar às 23:30');
    expect(items[2]).toHaveTextContent('Não confirmada (fora do resumo)');
    expect(items[2]).toHaveTextContent('Valores confirmados a partir da estimativa');
    expect(screen.getByRole('heading', { name: 'Refeições de 17/12/2026' })).toBeInTheDocument();
  });

  it('"Dia anterior", o campo de data e "Hoje" pedem o dia certo; "Próximo dia" fica desligado em hoje', async () => {
    serveDay((d) => HttpResponse.json(summary([], { date: d, confirmedCount: 0, withoutValueCount: 0, totals: { kcal: 0, proteinG: 0, carbsG: 0, fatG: 0 } })));
    render(<MealsView athleteId={ATHLETE} />);
    expect(await screen.findByText('Nenhuma refeição registrada neste dia.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Próximo dia' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Dia anterior' }));
    await waitFor(() => expect(days).toEqual(['2026-12-17', '2026-12-16']));
    fireEvent.change(screen.getByLabelText('Dia'), { target: { value: '2026-11-30' } });
    await waitFor(() => expect(days.at(-1)).toBe('2026-11-30'));
    fireEvent.click(screen.getByRole('button', { name: 'Hoje' }));
    await waitFor(() => expect(days.at(-1)).toBe('2026-12-17'));
    expect(await screen.findByText('Nenhuma refeição registrada neste dia.')).toBeInTheDocument();
  });

  it('carregando, erro com nova tentativa e sem internet', async () => {
    let n = 0;
    serveDay(() => (n++ === 0 ? apiError('INTERNAL', 500) : HttpResponse.json(summary([meal(1)]))));
    const { unmount } = render(<MealsView athleteId={ATHLETE} />);
    expect(screen.getAllByRole('status')[0]).toHaveTextContent('Carregando…');
    fireEvent.click(await screen.findByRole('button', { name: 'Tentar de novo' }));
    expect(await screen.findByText('Arroz, feijão e salada 1')).toBeInTheDocument();
    unmount();
    const online = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    serveDay(() => HttpResponse.error());
    render(<MealsView athleteId={ATHLETE} />);
    expect(await screen.findByText('Você está sem internet.')).toBeInTheDocument();
    online.mockRestore();
  });

  it('administrador sem papel de treinador recebe "sem permissão"; aluno inexistente, "não encontrado"', async () => {
    serveDay(() => apiError('FORBIDDEN', 403));
    const { unmount } = render(<MealsView athleteId={ATHLETE} />);
    expect(await screen.findByText('Você não tem acesso a esta tela.')).toBeInTheDocument();
    expect(screen.queryByText(/Falta a autorização/)).toBeNull();
    unmount();
    serveDay(() => apiError('NOT_FOUND', 404));
    render(<MealsView athleteId={ATHLETE} />);
    expect(await screen.findByText('Aluno não encontrado.')).toBeInTheDocument();
  });

  it.each([
    [['health'], 'Dados de saúde'],
    [['health_diary'], 'Diário de saúde'],
    [['health', 'health_diary'], 'Dados de saúde e Diário de saúde'],
    [[], 'Dados de saúde e Diário de saúde'],
  ])('CONSENT_REQUIRED com %j mostra qual autorização falta e que o treino não muda', async (kinds, text) => {
    serveDay(() => apiError('CONSENT_REQUIRED', 403, kinds.length ? [{ kinds }] : []));
    render(<MealsView athleteId={ATHLETE} />);
    const box = await screen.findByRole('alert');
    expect(box).toHaveTextContent(`Falta a autorização do aluno: ${text}.`);
    expect(box).toHaveTextContent('O treino do aluno não muda.');
    expect(within(box).getByRole('link', { name: 'Ver as autorizações do aluno' })).toHaveAttribute('href', `/athletes/${ATHLETE}`);
    expect(screen.queryByRole('list', { name: 'Refeições do dia' })).toBeNull();
  });

  it('sessão revogada volta ao login', async () => {
    serveDay(() => apiError('AUTH_SESSION_REVOKED', 401));
    render(<MealsView athleteId={ATHLETE} />);
    await waitFor(() => expect(nav.goTo).toHaveBeenCalledWith('/login/expired?motivo=revogada'));
  });
});

describe('Foto da refeição', () => {
  const withPhoto = () => serveDay(() => HttpResponse.json(summary([meal(2, { photoId: PHOTO })])));
  const linkCalls: string[] = [];
  const contentCalls: Array<{ url: string; auth: string | null }> = [];
  beforeEach(() => { linkCalls.length = 0; contentCalls.length = 0; });
  const serveLink = (resolver: () => Response) => server.use(http.get(`${B}/photos/:id/link`, ({ params }) => { linkCalls.push(String(params.id)); return resolver(); }));
  const serveContent = (resolver: () => Response) => server.use(http.get(`${B}/photos/:id/content`, ({ request }) => {
    contentCalls.push({ url: request.url, auth: request.headers.get('authorization') }); return resolver();
  }));

  it('a url da rota 89 vira caminho do /bff; url fora do formato é recusada', () => {
    expect(bffPhotoPath(link().url)).toBe(`/bff/photos/${PHOTO}/content?exp=1999999999&u=${ATHLETE}.${ATHLETE}&sig=${'b'.repeat(64)}`);
    expect(bffPhotoPath('https://outro.example/v1/photos/x/content')).toBeNull();
    expect(bffPhotoPath(`/v1/photos/${PHOTO}/content?exp=1&u=a.b&sig=c`)).toBeNull();
    expect(bffPhotoPath(`//outro.example/v1/photos/${PHOTO}/content`)).toBeNull();
  });

  it('só abre quando o treinador pede; busca o link e os bytes pelo /bff, sem Authorization; esconder libera a imagem', async () => {
    withPhoto(); serveLink(() => HttpResponse.json(link())); serveContent(jpeg);
    render(<MealsView athleteId={ATHLETE} />);
    const btn = await screen.findByRole('button', { name: 'Ver foto: Almoço às 12:30' });
    expect(linkCalls).toEqual([]); // nada é pedido antes do clique
    fireEvent.click(btn);
    const img = await screen.findByRole('img', { name: 'Foto da refeição: Almoço às 12:30' });
    expect(img).toHaveAttribute('src', created[0]);
    expect(linkCalls).toEqual([PHOTO]);
    expect(contentCalls).toHaveLength(1);
    expect(contentCalls[0]!.url).toBe(`${B}/photos/${PHOTO}/content?exp=1999999999&u=${ATHLETE}.${ATHLETE}&sig=${'b'.repeat(64)}`);
    expect(contentCalls[0]!.auth).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Esconder foto' }));
    expect(screen.queryByRole('img')).toBeNull();
    expect(revoked).toEqual([created[0]]);
  });

  it('link vencido no caminho (410): pede um link novo uma vez e abre', async () => {
    withPhoto(); serveLink(() => HttpResponse.json(link()));
    let n = 0;
    serveContent(() => (n++ === 0 ? apiError('LINK_EXPIRED', 410) : jpeg()));
    render(<MealsView athleteId={ATHLETE} />);
    fireEvent.click(await screen.findByRole('button', { name: /Ver foto/ }));
    expect(await screen.findByRole('img')).toBeInTheDocument();
    expect(linkCalls).toHaveLength(2);
    expect(contentCalls).toHaveLength(2);
  });

  it('410 duas vezes seguidas não entra em laço: mostra o erro e oferece nova tentativa', async () => {
    withPhoto(); serveLink(() => HttpResponse.json(link())); serveContent(() => apiError('LINK_EXPIRED', 410));
    render(<MealsView athleteId={ATHLETE} />);
    fireEvent.click(await screen.findByRole('button', { name: /Ver foto/ }));
    expect(await screen.findByText('Não foi possível abrir a foto.')).toBeInTheDocument();
    expect(linkCalls).toHaveLength(2);
    expect(screen.getByRole('button', { name: /Ver foto/ })).toHaveTextContent('Tentar de novo');
  });

  it('autorização revogada depois do link: a rota 90 responde 403 e a tela diz qual falta, sem imagem', async () => {
    withPhoto(); serveLink(() => HttpResponse.json(link())); serveContent(() => apiError('CONSENT_REQUIRED', 403, [{ kinds: ['health_diary'] }]));
    render(<MealsView athleteId={ATHLETE} />);
    fireEvent.click(await screen.findByRole('button', { name: /Ver foto/ }));
    expect(await screen.findByText('A foto não abre: falta a autorização do aluno: Diário de saúde.')).toBeInTheDocument();
    expect(screen.queryByRole('img')).toBeNull();
    expect(created).toEqual([]);
  });

  it('o link responde 403 CONSENT_REQUIRED: nenhum byte é pedido', async () => {
    withPhoto(); serveLink(() => apiError('CONSENT_REQUIRED', 403, [{ kinds: ['health'] }])); serveContent(jpeg);
    render(<MealsView athleteId={ATHLETE} />);
    fireEvent.click(await screen.findByRole('button', { name: /Ver foto/ }));
    expect(await screen.findByText('A foto não abre: falta a autorização do aluno: Dados de saúde.')).toBeInTheDocument();
    expect(contentCalls).toEqual([]);
  });

  it('foto apagada (404): avisa e não oferece nova tentativa; url fora do formato não é buscada', async () => {
    withPhoto(); serveLink(() => apiError('NOT_FOUND', 404)); serveContent(jpeg);
    const { unmount } = render(<MealsView athleteId={ATHLETE} />);
    fireEvent.click(await screen.findByRole('button', { name: /Ver foto/ }));
    expect(await screen.findByText('A foto não está mais disponível.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Ver foto/ })).toBeNull();
    unmount();
    serveLink(() => HttpResponse.json({ url: 'https://outro.example/foto.jpg', expiresAt: '2026-12-17T15:05:00.000Z' }));
    render(<MealsView athleteId={ATHLETE} />);
    fireEvent.click(await screen.findByRole('button', { name: /Ver foto/ }));
    expect(await screen.findByText('Não foi possível abrir a foto.')).toBeInTheDocument();
    expect(contentCalls).toEqual([]);
  });

  it('sem internet ao abrir a foto: avisa e mantém a refeição na tela', async () => {
    withPhoto(); serveLink(() => HttpResponse.error());
    render(<MealsView athleteId={ATHLETE} />);
    const btn = await screen.findByRole('button', { name: /Ver foto/ });
    const online = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    fireEvent.click(btn);
    expect(await screen.findByText('Você está sem internet. A foto abre quando a conexão voltar.')).toBeInTheDocument();
    expect(screen.getByText('Arroz, feijão e salada 2')).toBeInTheDocument();
    online.mockRestore();
  });

  it('sair da tela libera a imagem aberta', async () => {
    withPhoto(); serveLink(() => HttpResponse.json(link())); serveContent(jpeg);
    const { unmount } = render(<MealsView athleteId={ATHLETE} />);
    fireEvent.click(await screen.findByRole('button', { name: /Ver foto/ }));
    await screen.findByRole('img');
    unmount();
    expect(revoked).toEqual(created);
  });
});

describe('dado de saúde fora do console', () => {
  it('descrição, valores e id da foto nunca vão para o console, nem com erro', async () => {
    const spies = (['log', 'info', 'warn', 'error', 'debug'] as const).map((k) => vi.spyOn(console, k));
    serveDay(() => HttpResponse.json(summary([meal(2, { description: SENTINEL, photoId: PHOTO, kcal: 4321 })])));
    server.use(http.get(`${B}/photos/:id/link`, () => apiError('INTERNAL', 500)));
    render(<MealsView athleteId={ATHLETE} />);
    expect(await screen.findByText(SENTINEL)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Ver foto/ }));
    expect(await screen.findByText('Não foi possível abrir a foto.')).toBeInTheDocument();
    const logged = spies.flatMap((s) => s.mock.calls).map((c) => c.map(String).join(' ')).join('\n');
    expect(logged).not.toContain(SENTINEL);
    expect(logged).not.toContain(PHOTO);
    expect(logged).not.toContain('4321');
  });
});
