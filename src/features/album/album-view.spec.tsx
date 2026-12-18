import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { nav } from '@/features/auth';
import { server } from '@/test/msw';
import { AlbumView, groupByDay } from './album-view';

const B = 'http://localhost:3000/bff';
const ID = (n: number) => `0190a000-0000-7000-8000-00000260${String(n).padStart(4, '0')}`;
const ATHLETE = '0190a000-0000-7000-8000-0000000000d2';
const COACH = '0190a000-0000-7000-8000-0000000000a1';
const apiError = (code: string, status: number, details: unknown[] = []) => HttpResponse.json({ error: { code, message: 'x', details, requestId: 'r', retryAfterSec: null } }, { status });
const photo = (n: number, takenOn: string, angle: 'front' | 'side' | 'back') => ({ photoId: ID(n), angle, takenOn, width: 1200, height: 1600, createdAt: `${takenOn}T12:00:00.000Z` });
const PAGE1 = [photo(1, '2027-01-10', 'front'), photo(2, '2027-01-10', 'side'), photo(3, '2027-01-10', 'back'), photo(4, '2026-12-10', 'front')];
const link = (photoId: string) => ({ url: `/v1/photos/${photoId}/content?exp=1999999999&u=${ATHLETE}.${COACH}&sig=${'c'.repeat(64)}`, expiresAt: '2027-01-10T15:05:00.000Z' });
const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0xff, 0xd9]);
const jpeg = () => new HttpResponse(JPEG, { status: 200, headers: { 'content-type': 'image/jpeg', 'cache-control': 'private, no-store' } });

const listCalls: string[] = [];
const linkCalls: string[] = [];
const contentCalls: Array<{ url: string; auth: string | null }> = [];
const serveAlbum = (resolver: (cursor: string | null) => Response | Promise<Response>) =>
  server.use(http.get(`${B}/athletes/${ATHLETE}/album`, ({ request }) => {
    const u = new URL(request.url); listCalls.push(u.search); return resolver(u.searchParams.get('cursor'));
  }));
const serveLink = (resolver: () => Response) => server.use(http.get(`${B}/photos/:id/link`, ({ params }) => { linkCalls.push(String(params.id)); return resolver(); }));
const serveContent = (resolver: () => Response) => server.use(http.get(`${B}/photos/:id/content`, ({ request }) => {
  contentCalls.push({ url: request.url, auth: request.headers.get('authorization') }); return resolver();
}));
const okList = () => serveAlbum(() => HttpResponse.json({ items: PAGE1, nextCursor: null }));

let created: string[];
let revoked: string[];
beforeEach(() => {
  listCalls.length = 0; linkCalls.length = 0; contentCalls.length = 0; created = []; revoked = [];
  vi.spyOn(nav, 'goTo').mockImplementation(() => {});
  let n = 0;
  URL.createObjectURL = vi.fn(() => { const u = `blob:http://localhost:3000/album-${++n}`; created.push(u); return u; });
  URL.revokeObjectURL = vi.fn((u: string) => { revoked.push(u); });
});
afterEach(() => { vi.restoreAllMocks(); });

describe('agrupamento por dia', () => {
  it('mantém a ordem da rota 93 e junta as fotos do mesmo dia', () => {
    expect(groupByDay(PAGE1).map((g) => [g.day, g.photos.map((p) => p.angle)])).toEqual([
      ['2027-01-10', ['front', 'side', 'back']], ['2026-12-10', ['front']],
    ]);
    expect(groupByDay([])).toEqual([]);
  });
});

describe('Álbum do aluno (treinador)', () => {
  it('lista dia e ângulo, sem carregar imagem nem pedir link antes do clique', async () => {
    okList(); serveLink(() => HttpResponse.json(link(ID(1)))); serveContent(jpeg);
    render(<AlbumView athleteId={ATHLETE} />);
    const day1 = await screen.findByRole('list', { name: 'Fotos de 10/01/2027' });
    expect(listCalls).toEqual(['?limit=50']);
    expect(within(day1).getAllByRole('listitem').map((li) => li.querySelector('p')?.textContent)).toEqual(['Frente', 'Lado', 'Costas']);
    expect(within(screen.getByRole('list', { name: 'Fotos de 10/12/2026' })).getAllByRole('listitem')).toHaveLength(1);
    expect(screen.getByRole('heading', { name: '10/01/2027', level: 2 })).toBeInTheDocument();
    expect(screen.getByText('4 fotos')).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: /^Abrir foto/ })).toHaveLength(4);
    expect(screen.getByRole('button', { name: 'Abrir foto de lado de 10/01/2027' })).toHaveTextContent('Abrir foto');
    expect(screen.queryByRole('img')).toBeNull();
    expect(linkCalls).toEqual([]); // zero chamadas à rota 89 na carga
    expect(contentCalls).toEqual([]);
    expect(created).toEqual([]);
  });

  it('"Abrir foto" pede o link e os bytes pelo /bff, sem Authorization e sem cache; a imagem vira blob: e fechar a libera', async () => {
    okList(); serveLink(() => HttpResponse.json(link(ID(1)))); serveContent(jpeg);
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    render(<AlbumView athleteId={ATHLETE} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Abrir foto de frente de 10/01/2027' }));
    const img = await screen.findByRole('img', { name: 'Foto de frente de 10/01/2027' });
    expect(img).toHaveAttribute('src', created[0]);
    expect(created[0]).toMatch(/^blob:/);
    expect(screen.getByRole('group', { name: 'Foto aberta' })).toContainElement(img);
    expect(linkCalls).toEqual([ID(1)]);
    expect(contentCalls).toHaveLength(1);
    expect(contentCalls[0]!.url).toBe(`${B}/photos/${ID(1)}/content?exp=1999999999&u=${ATHLETE}.${COACH}&sig=${'c'.repeat(64)}`);
    expect(contentCalls[0]!.auth).toBeNull();
    const byteCall = fetchSpy.mock.calls.find(([u]) => String(u).includes('/content?'));
    expect(byteCall?.[1]).toMatchObject({ cache: 'no-store', credentials: 'same-origin' }); // a foto não fica no cache do navegador
    expect(screen.getAllByRole('img')).toHaveLength(1); // as outras fotos continuam fechadas
    fireEvent.click(screen.getByRole('button', { name: 'Fechar foto' }));
    expect(screen.queryByRole('img')).toBeNull();
    expect(revoked).toEqual([created[0]]);
  });

  it('link vencido no caminho (410): pede outro link uma vez e abre; 410 de novo mostra o erro sem laço', async () => {
    okList(); serveLink(() => HttpResponse.json(link(ID(2))));
    let n = 0;
    serveContent(() => (n++ === 0 ? apiError('LINK_EXPIRED', 410) : jpeg()));
    const { unmount } = render(<AlbumView athleteId={ATHLETE} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Abrir foto de lado de 10/01/2027' }));
    expect(await screen.findByRole('img', { name: 'Foto de lado de 10/01/2027' })).toBeInTheDocument();
    expect([linkCalls.length, contentCalls.length]).toEqual([2, 2]);
    unmount();
    linkCalls.length = 0;
    serveContent(() => apiError('LINK_EXPIRED', 410));
    render(<AlbumView athleteId={ATHLETE} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Abrir foto de lado de 10/01/2027' }));
    expect(await screen.findByText('Não foi possível abrir a foto.')).toBeInTheDocument();
    expect(linkCalls).toHaveLength(2);
    expect(screen.getByRole('button', { name: 'Abrir foto de lado de 10/01/2027' })).toHaveTextContent('Tentar de novo');
  });

  it.each([
    [['album_coach'], 'Álbum para o treinador'],
    [['album'], 'Álbum de evolução'],
    [['album', 'album_coach'], 'Álbum de evolução e Álbum para o treinador'],
    [[], 'Álbum de evolução e Álbum para o treinador'],
  ])('CONSENT_REQUIRED com %j diz qual autorização falta e que o treino não muda', async (kinds, text) => {
    serveAlbum(() => apiError('CONSENT_REQUIRED', 403, kinds.length ? [{ kinds }] : []));
    render(<AlbumView athleteId={ATHLETE} />);
    const box = await screen.findByRole('alert');
    expect(box).toHaveTextContent(`Falta a autorização do aluno: ${text}.`);
    expect(box).toHaveTextContent('O treino do aluno não muda.');
    expect(within(box).getByRole('link', { name: 'Ver as autorizações do aluno' })).toHaveAttribute('href', `/athletes/${ATHLETE}`);
    expect(screen.queryByRole('button', { name: /Abrir foto/ })).toBeNull();
  });

  it('autorização revogada depois da lista: a rota 89 ou a 90 responde 403 e a tela diz qual falta, sem imagem', async () => {
    okList(); serveLink(() => apiError('CONSENT_REQUIRED', 403, [{ kinds: ['album_coach'] }])); serveContent(jpeg);
    const { unmount } = render(<AlbumView athleteId={ATHLETE} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Abrir foto de costas de 10/01/2027' }));
    expect(await screen.findByText('A foto não abre: falta a autorização do aluno: Álbum para o treinador.')).toBeInTheDocument();
    expect(contentCalls).toEqual([]);
    unmount();
    serveLink(() => HttpResponse.json(link(ID(3)))); serveContent(() => apiError('CONSENT_REQUIRED', 403, [{ kinds: ['album'] }]));
    render(<AlbumView athleteId={ATHLETE} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Abrir foto de costas de 10/01/2027' }));
    expect(await screen.findByText('A foto não abre: falta a autorização do aluno: Álbum de evolução.')).toBeInTheDocument();
    expect(screen.queryByRole('img')).toBeNull();
    expect(created).toEqual([]);
  });

  it('foto apagada pelo aluno (404): avisa e não oferece nova tentativa; url fora do formato não é buscada', async () => {
    okList(); serveLink(() => apiError('NOT_FOUND', 404)); serveContent(jpeg);
    const { unmount } = render(<AlbumView athleteId={ATHLETE} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Abrir foto de frente de 10/12/2026' }));
    expect(await screen.findByText('A foto não está mais disponível.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Abrir foto de frente de 10/12/2026' })).toBeNull();
    unmount();
    serveLink(() => HttpResponse.json({ url: 'https://outro.example/foto.jpg', expiresAt: '2027-01-10T15:05:00.000Z' }));
    render(<AlbumView athleteId={ATHLETE} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Abrir foto de frente de 10/12/2026' }));
    expect(await screen.findByText('Não foi possível abrir a foto.')).toBeInTheDocument();
    expect(contentCalls).toEqual([]);
  });

  it('sem internet ao abrir a foto: avisa e mantém a lista', async () => {
    okList(); serveLink(() => HttpResponse.error());
    render(<AlbumView athleteId={ATHLETE} />);
    const btn = await screen.findByRole('button', { name: 'Abrir foto de frente de 10/01/2027' });
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    fireEvent.click(btn);
    expect(await screen.findByText('Você está sem internet. A foto abre quando a conexão voltar.')).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: /^Abrir foto/ })).toHaveLength(4);
  });

  it('sair da tela libera a imagem aberta', async () => {
    okList(); serveLink(() => HttpResponse.json(link(ID(1)))); serveContent(jpeg);
    const { unmount } = render(<AlbumView athleteId={ATHLETE} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Abrir foto de frente de 10/01/2027' }));
    await screen.findByRole('img');
    unmount();
    expect(revoked).toEqual(created);
    expect(created).toHaveLength(1);
  });
});

describe('seis estados da tela', () => {
  it('carregando, erro com nova tentativa e lista', async () => {
    let n = 0;
    serveAlbum(() => (n++ === 0 ? apiError('INTERNAL', 500) : HttpResponse.json({ items: PAGE1, nextCursor: null })));
    render(<AlbumView athleteId={ATHLETE} />);
    expect(screen.getAllByRole('status')[0]).toHaveTextContent('Carregando…');
    fireEvent.click(await screen.findByRole('button', { name: 'Tentar de novo' }));
    expect(await screen.findByRole('list', { name: 'Fotos de 10/01/2027' })).toBeInTheDocument();
  });

  it('vazio', async () => {
    serveAlbum(() => HttpResponse.json({ items: [], nextCursor: null }));
    render(<AlbumView athleteId={ATHLETE} />);
    expect(await screen.findByText('O aluno ainda não guardou fotos no álbum.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Abrir foto/ })).toBeNull();
  });

  it('sem internet; com a rede de volta, a lista volta', async () => {
    const online = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    let n = 0;
    serveAlbum(() => (n++ === 0 ? HttpResponse.error() : HttpResponse.json({ items: PAGE1, nextCursor: null })));
    render(<AlbumView athleteId={ATHLETE} />);
    expect(await screen.findByText('Você está sem internet.')).toBeInTheDocument();
    online.mockReturnValue(true);
    window.dispatchEvent(new Event('online'));
    expect(await screen.findByRole('list', { name: 'Fotos de 10/01/2027' })).toBeInTheDocument();
  });

  it('administrador sem papel de treinador recebe "sem permissão"; aluno sem vínculo, "não encontrado"', async () => {
    serveAlbum(() => apiError('FORBIDDEN', 403));
    const { unmount } = render(<AlbumView athleteId={ATHLETE} />);
    expect(await screen.findByText('Você não tem acesso a esta tela.')).toBeInTheDocument();
    expect(screen.queryByText(/Falta a autorização/)).toBeNull();
    unmount();
    serveAlbum(() => apiError('NOT_FOUND', 404));
    render(<AlbumView athleteId={ATHLETE} />);
    expect(await screen.findByText('Aluno não encontrado.')).toBeInTheDocument();
  });

  it('sessão revogada volta ao login', async () => {
    serveAlbum(() => apiError('AUTH_SESSION_REVOKED', 401));
    render(<AlbumView athleteId={ATHLETE} />);
    await waitFor(() => expect(nav.goTo).toHaveBeenCalledWith('/login/expired?motivo=revogada'));
  });
});

describe('páginas', () => {
  it('"Carregar mais" usa o cursor, acrescenta sem repetir e, se falhar, avisa e deixa tentar de novo', async () => {
    let fail = true;
    serveAlbum((cursor) => {
      if (cursor === null) return HttpResponse.json({ items: PAGE1.slice(0, 2), nextCursor: 'cursor-2' });
      if (fail) { fail = false; return apiError('INTERNAL', 500); }
      return HttpResponse.json({ items: PAGE1.slice(1), nextCursor: null }); // a 2 repete
    });
    render(<AlbumView athleteId={ATHLETE} />);
    await screen.findByRole('list', { name: 'Fotos de 10/01/2027' });
    expect(screen.queryByText(/^\d+ fotos?$/)).toBeNull(); // sem total enquanto há mais páginas
    fireEvent.click(screen.getByRole('button', { name: 'Carregar mais fotos' }));
    expect(await screen.findByText('Não foi possível carregar mais fotos. Tente de novo.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Carregar mais fotos' }));
    expect(await screen.findByText('4 fotos')).toBeInTheDocument();
    expect(listCalls).toEqual(['?limit=50', '?limit=50&cursor=cursor-2', '?limit=50&cursor=cursor-2']);
    expect(screen.getAllByRole('button', { name: /^Abrir foto/ })).toHaveLength(4);
    expect(screen.queryByRole('button', { name: 'Carregar mais fotos' })).toBeNull();
  });
});

describe('dado do álbum fora do console e dos rótulos', () => {
  it('ids, dias e links nunca vão para o console, nem com erro', async () => {
    const spies = (['log', 'info', 'warn', 'error', 'debug'] as const).map((k) => vi.spyOn(console, k));
    okList();
    let n = 0;
    serveLink(() => (n++ === 0 ? apiError('INTERNAL', 500) : HttpResponse.json(link(ID(1)))));
    serveContent(() => apiError('INTERNAL', 500));
    render(<AlbumView athleteId={ATHLETE} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Abrir foto de frente de 10/01/2027' }));
    expect(await screen.findByText('Não foi possível abrir a foto.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Abrir foto de frente de 10/01/2027' }));
    await waitFor(() => expect(contentCalls).toHaveLength(1));
    expect(await screen.findByText('Não foi possível abrir a foto.')).toBeInTheDocument();
    const logged = spies.flatMap((s) => s.mock.calls).map((c) => c.map(String).join(' ')).join('\n');
    for (const p of PAGE1) expect(logged).not.toContain(p.photoId);
    expect(logged).not.toContain('2027-01-10');
    expect(logged).not.toContain('sig=');
  });

  it('rótulos e textos alternativos trazem só ângulo e dia', async () => {
    okList(); serveLink(() => HttpResponse.json(link(ID(4)))); serveContent(jpeg);
    const { container } = render(<AlbumView athleteId={ATHLETE} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Abrir foto de frente de 10/12/2026' }));
    await screen.findByRole('img', { name: 'Foto de frente de 10/12/2026' });
    const labels = [...container.querySelectorAll('[aria-label], [alt]')].map((el) => el.getAttribute('aria-label') ?? el.getAttribute('alt') ?? '');
    for (const l of labels) expect(l).toMatch(/^(Fotos do álbum|Fotos de \d{2}\/\d{2}\/\d{4}|Foto aberta|(Abrir foto|Foto) de (frente|lado|costas) de \d{2}\/\d{2}\/\d{4})$/);
  });
});
