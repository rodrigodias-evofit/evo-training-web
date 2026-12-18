import { fireEvent, render, screen, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { nav } from '@/features/auth';
import { server } from '@/test/msw';
import { AiUsageView, formatMonth } from './ai-usage-view';

const B = 'http://localhost:3000/bff';
const URL_24 = `${B}/team/ai-usage`;
const apiError = (code: string, status: number) => HttpResponse.json({ error: { code, message: 'x', details: [], requestId: 'r', retryAfterSec: null } }, { status });
const usage = (over: Record<string, unknown> = {}) => ({
  month: '2026-12', limitMicro: 1_000_000, spentMicro: 0, reservedMicro: 0, warn80: false,
  byKind: [
    { kind: 'week', calls: 4, succeeded: 3, failed: 1, costMicro: 1_200_000 },
    { kind: 'meal', calls: 2, succeeded: 2, failed: 0, costMicro: 300_000 },
  ],
  ...over,
});
const serve = (resolver: () => Response | Promise<Response>) => server.use(http.get(URL_24, resolver));
const ready = () => screen.findByText('Mês: dezembro de 2026');
const WARN = 'Você usou 80% ou mais do limite de IA deste mês.';
const OVER = 'O limite de IA do mês foi atingido. Os pedidos novos ficam bloqueados até o próximo mês.';
const usd = (s: string) => s.replace(' ', '\u00a0');

let goTo: ReturnType<typeof vi.spyOn>;
beforeEach(() => { goTo = vi.spyOn(nav, 'goTo').mockImplementation(() => {}); });

describe('tela /team/ai: faixa de uso e aviso de 80%', () => {
  it('79,9% do limite: sem faixa de aviso; a barra mostra 79% e os valores em dólar', async () => {
    serve(() => HttpResponse.json(usage({ spentMicro: 799_000, reservedMicro: 0 })));
    render(<AiUsageView />);
    await ready();
    const bar = screen.getByRole('progressbar', { name: '79% do limite do mês' });
    expect(bar).toHaveAttribute('aria-valuenow', '79');
    expect(screen.queryByText(WARN)).toBeNull();
    expect(screen.queryByText(OVER)).toBeNull();
    expect(screen.getByText('US$ 0,80')).toBeInTheDocument(); // 799.000 micro (o Testing Library troca o espaço sem quebra por espaço comum)
    expect(screen.getByText('US$ 1,00')).toBeInTheDocument(); // limite
  });

  it('80% (gasto mais reserva): a faixa aparece com role="status"', async () => {
    serve(() => HttpResponse.json(usage({ spentMicro: 700_000, reservedMicro: 100_000 })));
    render(<AiUsageView />);
    await ready();
    expect(screen.getByText(WARN)).toHaveAttribute('role', 'status');
    expect(screen.getByRole('progressbar', { name: '80% do limite do mês' })).toHaveAttribute('aria-valuenow', '80');
    expect(screen.queryByText(OVER)).toBeNull();
  });

  it('100% ou mais: texto de limite atingido; a barra para em 100 e o rótulo diz o valor real', async () => {
    serve(() => HttpResponse.json(usage({ spentMicro: 1_200_000, warn80: true })));
    render(<AiUsageView />);
    await ready();
    expect(screen.getByText(OVER)).toHaveAttribute('role', 'status');
    expect(screen.queryByText(WARN)).toBeNull();
    expect(screen.getByRole('progressbar', { name: '120% do limite do mês' })).toHaveAttribute('aria-valuenow', '100');
  });

  it('a API avisa (warn80) e a conta local não: vale o aviso', async () => {
    serve(() => HttpResponse.json(usage({ spentMicro: 100, warn80: true })));
    render(<AiUsageView />);
    await ready();
    expect(screen.getByText(WARN)).toBeInTheDocument();
  });

  it('mês sem limite (0): diz que o limite não está definido, sem barra e sem dividir por zero', async () => {
    serve(() => HttpResponse.json(usage({ limitMicro: 0, spentMicro: 500_000 })));
    render(<AiUsageView />);
    await ready();
    expect(screen.getByText('O limite de IA não está definido.')).toBeInTheDocument();
    expect(screen.queryByRole('progressbar')).toBeNull();
    expect(screen.queryByText(/NaN|Infinity/)).toBeNull();
  });
});

describe('tela /team/ai: contagens e tabela por tipo', () => {
  it('contagens de semana, refeição, gordura (0) e falhos, e a tabela confere com os dados', async () => {
    serve(() => HttpResponse.json(usage({ spentMicro: 1_500_000, limitMicro: 10_000_000 })));
    render(<AiUsageView />);
    await ready();
    const counts = (label: string) => screen.getByText(label).closest('li')!;
    expect(counts('Pedidos de semana')).toHaveTextContent('4');
    expect(counts('Pedidos de refeição')).toHaveTextContent('2');
    expect(counts('Pedidos de gordura corporal')).toHaveTextContent('0');
    expect(counts('Pedidos que falharam')).toHaveTextContent('1');
    const table = within(screen.getByRole('region', { name: 'Tabela de pedidos por tipo, com rolagem lateral' }));
    const rows = table.getAllByRole('row').map((r) => r.textContent);
    expect(rows).toEqual([
      'TipoPedidosConcluídosFalharamCusto',
      `Semana431${usd('US$ 1,20')}`,
      `Refeição220${usd('US$ 0,30')}`,
      `Gordura corporal000${usd('US$ 0,00')}`,
      `Total651${usd('US$ 1,50')}`,
    ]);
  });

  it('vazio: sem pedidos no mês mostra a mensagem e não mostra a tabela', async () => {
    serve(() => HttpResponse.json(usage({ byKind: [] })));
    render(<AiUsageView />);
    await ready();
    expect(screen.getByText('Ainda não houve pedidos de IA este mês.')).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: /Tabela de pedidos/ })).toBeNull();
  });

  it('o mês aparece por extenso', () => {
    expect(formatMonth('2026-12')).toBe('dezembro de 2026');
    expect(formatMonth('2027-01')).toBe('janeiro de 2027');
    expect(formatMonth('x')).toBe('x');
  });
});

describe('tela /team/ai: estados', () => {
  it('carregando: mostra "Carregando…" e depois o conteúdo', async () => {
    serve(() => HttpResponse.json(usage()));
    render(<AiUsageView />);
    expect(screen.getAllByRole('status')[0]).toHaveTextContent('Carregando…');
    expect(await ready()).toBeInTheDocument();
  });
  it('erro: 500 mostra o alerta e "Tentar de novo" carrega a tela', async () => {
    let n = 0;
    serve(() => (n++ === 0 ? apiError('INTERNAL', 500) : HttpResponse.json(usage())));
    render(<AiUsageView />);
    expect(await screen.findByText('Não foi possível concluir. Tente de novo.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }));
    expect(await ready()).toBeInTheDocument();
  });
  it('sem internet: mostra "Você está sem internet."', async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    serve(() => HttpResponse.error());
    render(<AiUsageView />);
    expect(await screen.findByText('Você está sem internet.')).toBeInTheDocument();
  });
  it('sem permissão: 403 mostra "Só o administrador vê esta tela."', async () => {
    serve(() => apiError('FORBIDDEN', 403));
    render(<AiUsageView />);
    expect(await screen.findByRole('alert')).toHaveTextContent('Só o administrador vê esta tela.');
    expect(screen.queryByText(/US\$/)).toBeNull();
  });
  it('sessão revogada: 401 leva ao login com o motivo', async () => {
    serve(() => apiError('AUTH_SESSION_REVOKED', 401));
    render(<AiUsageView />);
    expect(await screen.findByText('Sua sessão foi encerrada.')).toBeInTheDocument();
    expect(goTo).toHaveBeenCalledWith('/login/expired?motivo=revogada');
  });
});
