import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { nav } from '@/features/auth';
import { server } from '@/test/msw';
import { MeasurementsView } from './measurements-view';
import { MetricChart } from './metric-chart';
import { tableRows } from './metric-table';
import { seriesFor, type MeasurementDto } from './series';

const B = 'http://localhost:3000/bff';
const ATHLETE = '0190a000-0000-7000-8000-0000000000d2';
const ID = (n: number) => `0190a000-0000-7000-8000-00000250${String(n).padStart(4, '0')}`;
const apiError = (code: string, status: number, details: unknown[] = []) => HttpResponse.json({ error: { code, message: 'x', details, requestId: 'r', retryAfterSec: null } }, { status });
const row = (id: string, measuredOn: string, createdAt: string, over: Partial<MeasurementDto>): MeasurementDto => ({
  id, measuredOn, weightKg: 0, waistCm: null, hipCm: null, chestCm: null, armCm: null, thighCm: null, rev: 1, createdAt, ...over,
});
// Vetor fixo da HIST-ET-025, na ordem da rota 92 (data, depois chegada, decrescentes).
const VECTOR: MeasurementDto[] = [
  row(ID(4), '2027-01-15', '2027-01-15T10:00:00.000Z', { weightKg: 78.1, waistCm: 81.0, thighCm: 55.0 }),
  row(ID(3), '2027-01-08', '2027-01-08T10:00:00.000Z', { weightKg: 78.9, waistCm: 82.0 }),
  row(ID(2), '2027-01-01', '2027-01-01T11:00:00.000Z', { weightKg: 79.6 }),
  row(ID(1), '2027-01-01', '2027-01-01T10:00:00.000Z', { weightKg: 80.0 }),
];

const calls: string[] = [];
const serve = (resolver: (url: URL) => Response | Promise<Response>) =>
  server.use(http.get(`${B}/athletes/${ATHLETE}/measurements`, ({ request }) => { const u = new URL(request.url); calls.push(u.search); return resolver(u); }));
const page = (items: MeasurementDto[], nextCursor: string | null = null) => HttpResponse.json({ items, nextCursor });

beforeEach(() => { calls.length = 0; vi.spyOn(nav, 'goTo').mockImplementation(() => {}); });
afterEach(() => { vi.restoreAllMocks(); });

describe('MetricChart', () => {
  it('desenha o SVG com rótulo, os pontos do vetor e nenhum atributo style (CSP)', () => {
    const { container } = render(<MetricChart metric="weightKg" points={seriesFor(VECTOR, 'weightKg')} />);
    const svg = screen.getByRole('img', { name: 'Gráfico de Peso: 3 registros, de 01/01/2027 a 15/01/2027' });
    expect(svg.getAttribute('viewBox')).toBe('0 0 320 160');
    const dots = [...svg.querySelectorAll('circle')].map((c) => [Number(c.getAttribute('cx')), Number(c.getAttribute('cy'))] as const);
    expect(dots.map(([x]) => x)).toEqual([24, 160, 296]);
    for (const [, y] of dots) { expect(y).toBeGreaterThanOrEqual(24); expect(y).toBeLessThanOrEqual(136); }
    expect(dots[2]![1]).toBeGreaterThan(dots[0]![1]); // 78,1 abaixo de 79,6
    expect(svg.querySelector('path')!.getAttribute('d')).toMatch(/^M 24 /);
    expect(container.querySelector('[style]')).toBeNull();
  });

  it('sem pontos não desenha nada', () => {
    const { container } = render(<MetricChart metric="thighCm" points={[]} />);
    expect(container.querySelector('svg')).toBeNull();
  });
});

describe('tabela por data', () => {
  it('uma linha por data, a mais recente primeiro, com a mesma regra do gráfico', () => {
    expect(tableRows(VECTOR)).toEqual([
      { date: '2027-01-15', values: { weightKg: 78.1, waistCm: 81, hipCm: null, chestCm: null, armCm: null, thighCm: 55 } },
      { date: '2027-01-08', values: { weightKg: 78.9, waistCm: 82, hipCm: null, chestCm: null, armCm: null, thighCm: null } },
      { date: '2027-01-01', values: { weightKg: 79.6, waistCm: null, hipCm: null, chestCm: null, armCm: null, thighCm: null } },
    ]);
  });
});

describe('Medidas do aluno (treinador)', () => {
  it('peso: último registro, -1,5 kg desde o primeiro, -0,8 kg desde o último, gráfico e tabela', async () => {
    serve(() => page(VECTOR));
    render(<MeasurementsView athleteId={ATHLETE} />);
    const card = (await screen.findByRole('heading', { name: 'Último registro' })).closest('section')!;
    expect(card).toHaveTextContent('78,1 kg em 15/01/2027');
    expect(card).toHaveTextContent('-1,5 kg desde o primeiro registro (79,6 kg em 01/01/2027)');
    expect(card).toHaveTextContent('-0,8 kg desde o último registro (78,9 kg em 08/01/2027)');
    expect(screen.getByRole('img', { name: 'Gráfico de Peso: 3 registros, de 01/01/2027 a 15/01/2027' })).toBeInTheDocument();
    const table = within(screen.getByRole('region', { name: /Tabela de medidas por data/ })).getByRole('table');
    const rows = within(table).getAllByRole('row');
    expect(rows).toHaveLength(4); // cabeçalho e 3 datas
    expect(rows[1]).toHaveTextContent('15/01/202778,181,0———55,0');
    expect(rows[3]).toHaveTextContent('01/01/202779,6—————');
    expect(calls).toEqual(['?limit=100']);
  });

  it('trocar a medida: cintura mostra -1,0 cm; coxa (1 ponto) mostra o estado vazio com instrução', async () => {
    serve(() => page(VECTOR));
    render(<MeasurementsView athleteId={ATHLETE} />);
    const select = await screen.findByLabelText('Medida');
    fireEvent.change(select, { target: { value: 'waistCm' } });
    expect(screen.getByText(/desde o primeiro registro/).closest('li')).toHaveTextContent('-1,0 cm desde o primeiro registro (82,0 cm em 08/01/2027)');
    expect(screen.getByRole('img', { name: 'Gráfico de Cintura: 2 registros, de 08/01/2027 a 15/01/2027' })).toBeInTheDocument();
    fireEvent.change(select, { target: { value: 'thighCm' } });
    expect(screen.getByText('Registre pelo menos duas medidas para ver o gráfico.')).toBeInTheDocument();
    expect(screen.queryByRole('img')).toBeNull();
    expect(screen.getByRole('table')).toBeInTheDocument(); // a tabela continua com o valor da coxa
  });

  it('lê todas as páginas (limit 100, seguindo nextCursor) antes de mostrar', async () => {
    serve((u) => (u.searchParams.get('cursor') === 'c2' ? page(VECTOR.slice(2)) : page(VECTOR.slice(0, 2), 'c2')));
    render(<MeasurementsView athleteId={ATHLETE} />);
    expect(await screen.findByRole('img', { name: /3 registros/ })).toBeInTheDocument();
    expect(calls).toEqual(['?limit=100', '?limit=100&cursor=c2']);
  });

  it('cursor repetido não entra em laço', async () => {
    serve(() => page(VECTOR, 'mesmo'));
    render(<MeasurementsView athleteId={ATHLETE} />);
    await screen.findByRole('heading', { name: 'Último registro' });
    expect(calls).toHaveLength(2);
  });

  it('sem nenhuma medida: estado vazio', async () => {
    serve(() => page([]));
    render(<MeasurementsView athleteId={ATHLETE} />);
    expect(await screen.findByText('O aluno ainda não registrou medidas.')).toBeInTheDocument();
    expect(screen.queryByLabelText('Medida')).toBeNull();
  });

  it('carregando, erro com nova tentativa e sem internet', async () => {
    let n = 0;
    serve(() => (n++ === 0 ? apiError('INTERNAL', 500) : page(VECTOR)));
    const { unmount } = render(<MeasurementsView athleteId={ATHLETE} />);
    expect(screen.getByRole('status')).toHaveTextContent('Carregando…');
    fireEvent.click(await screen.findByRole('button', { name: 'Tentar de novo' }));
    expect(await screen.findByRole('heading', { name: 'Último registro' })).toBeInTheDocument();
    unmount();
    const online = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    serve(() => HttpResponse.error());
    render(<MeasurementsView athleteId={ATHLETE} />);
    expect(await screen.findByText('Você está sem internet.')).toBeInTheDocument();
    online.mockRestore();
  });

  it('falha na segunda página: nada parcial aparece', async () => {
    serve((u) => (u.searchParams.get('cursor') ? apiError('INTERNAL', 500) : page(VECTOR.slice(0, 2), 'c2')));
    render(<MeasurementsView athleteId={ATHLETE} />);
    expect(await screen.findByRole('button', { name: 'Tentar de novo' })).toBeInTheDocument();
    expect(screen.queryByRole('table')).toBeNull();
  });

  it('administrador sem papel de treinador: "sem permissão"; treinador sem vínculo: "não encontrado"', async () => {
    serve(() => apiError('FORBIDDEN', 403));
    const { unmount } = render(<MeasurementsView athleteId={ATHLETE} />);
    expect(await screen.findByText('Você não tem acesso a esta tela.')).toBeInTheDocument();
    expect(screen.queryByText(/Falta a autorização/)).toBeNull();
    unmount();
    serve(() => apiError('NOT_FOUND', 404));
    render(<MeasurementsView athleteId={ATHLETE} />);
    expect(await screen.findByText('Aluno não encontrado.')).toBeInTheDocument();
    expect(screen.getByText('Você só vê as medidas dos alunos vinculados a você.')).toBeInTheDocument();
  });

  it.each([
    [['health'], 'Dados de saúde'],
    [['health_diary'], 'Diário de saúde'],
    [['health', 'health_diary'], 'Dados de saúde e Diário de saúde'],
    [[], 'Dados de saúde e Diário de saúde'],
  ])('CONSENT_REQUIRED com %j mostra qual autorização falta e que o treino não muda', async (kinds, text) => {
    serve(() => apiError('CONSENT_REQUIRED', 403, kinds.length ? [{ kinds }] : []));
    render(<MeasurementsView athleteId={ATHLETE} />);
    const box = await screen.findByRole('alert');
    expect(box).toHaveTextContent(`Falta a autorização do aluno: ${text}.`);
    expect(box).toHaveTextContent('O treino do aluno não muda.');
    expect(within(box).getByRole('link', { name: 'Ver as autorizações do aluno' })).toHaveAttribute('href', `/athletes/${ATHLETE}`);
    expect(screen.queryByRole('table')).toBeNull();
  });

  it('sessão revogada volta ao login', async () => {
    serve(() => apiError('AUTH_SESSION_REVOKED', 401));
    render(<MeasurementsView athleteId={ATHLETE} />);
    await waitFor(() => expect(nav.goTo).toHaveBeenCalledWith('/login/expired?motivo=revogada'));
  });
});

describe('dado de saúde fora do console', () => {
  it('os valores sentinela (peso 97,3 e cintura 88,8) nunca vão para o console, nem com erro', async () => {
    const spies = (['log', 'info', 'warn', 'error', 'debug'] as const).map((k) => vi.spyOn(console, k));
    const sentinel = [row(ID(7), '2027-01-08', '2027-01-08T10:00:00.000Z', { weightKg: 97.3, waistCm: 88.8 }), row(ID(6), '2027-01-01', '2027-01-01T10:00:00.000Z', { weightKg: 96.1, waistCm: 89.9 })];
    let n = 0;
    serve(() => (n++ === 0 ? page(sentinel) : apiError('INTERNAL', 500)));
    render(<MeasurementsView athleteId={ATHLETE} />);
    expect(await screen.findByText('97,3 kg em 08/01/2027')).toBeInTheDocument();
    window.dispatchEvent(new Event('online')); // segunda leitura falha
    expect(await screen.findByRole('button', { name: 'Tentar de novo' })).toBeInTheDocument();
    const logged = spies.flatMap((s) => s.mock.calls).map((c) => c.map(String).join(' ')).join('\n');
    for (const v of ['97.3', '97,3', '88.8', '88,8']) expect(logged).not.toContain(v);
  });
});
