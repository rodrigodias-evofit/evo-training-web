import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { delay, http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import { server } from '@/test/msw';
import { AthleteList } from './athlete-list';

const B = 'http://localhost:3000/bff';
const ID = (n: number) => `0190a000-0000-7000-8000-0000000000${String(n).padStart(2, '0')}`;
const athlete = (n: number, name = `Aluno ${n}`, coach: { id: string; name: string } | null = { id: ID(90), name: 'Treinador Um' }) => ({ id: ID(n), name, email: `a${n}@exemplo.test`, status: 'active', coach });
const page = (items: unknown[], nextCursor: string | null = null) => HttpResponse.json({ items, nextCursor });

describe('lista de alunos', () => {
  it('colunas Nome, E-mail e Treinador; cada nome leva a /athletes/<id>; sem treinador mostra "Sem treinador"', async () => {
    server.use(http.get(`${B}/athletes`, () => page([athlete(1), athlete(2, 'Aluna Sem Treinador', null)])));
    render(<AthleteList />);
    const link = await screen.findByRole('link', { name: 'Aluno 1' });
    expect(link).toHaveAttribute('href', `/athletes/${ID(1)}`);
    expect(screen.getAllByRole('columnheader').map((h) => h.textContent)).toEqual(['Nome', 'E-mail', 'Treinador']);
    const row = screen.getByRole('link', { name: 'Aluna Sem Treinador' }).closest('tr')!;
    expect(within(row).getByText('Sem treinador')).toBeInTheDocument();
  });
  it('a primeira chamada pede status=active; "Desativados" pede status=disabled', async () => {
    const seen: URLSearchParams[] = [];
    server.use(http.get(`${B}/athletes`, ({ request }) => { seen.push(new URL(request.url).searchParams); return page([athlete(1)]); }));
    render(<AthleteList />);
    await screen.findByText('Aluno 1');
    expect(seen[0]!.get('status')).toBe('active');
    expect(seen[0]!.has('q')).toBe(false);
    fireEvent.change(screen.getByLabelText('Estado'), { target: { value: 'disabled' } });
    await waitFor(() => expect(seen.some((p) => p.get('status') === 'disabled')).toBe(true));
  });
  it('a busca espera 300 ms sem digitar: digitar rápido envia só o texto final', async () => {
    const seen: string[] = [];
    server.use(http.get(`${B}/athletes`, ({ request }) => { seen.push(new URL(request.url).searchParams.get('q') ?? ''); return page([athlete(1)]); }));
    render(<AthleteList />);
    await screen.findByText('Aluno 1');
    const box = screen.getByLabelText('Buscar por nome');
    for (const v of ['b', 'br', 'bru']) fireEvent.change(box, { target: { value: v } });
    await new Promise((r) => setTimeout(r, 200));
    expect(seen).toEqual(['']); // ainda dentro dos 300 ms: nada novo foi pedido
    await waitFor(() => expect(seen).toEqual(['', 'bru']));
  });
  it('resposta antiga nunca troca a mais nova', async () => {
    server.use(http.get(`${B}/athletes`, async ({ request }) => {
      const q = new URL(request.url).searchParams.get('q');
      if (q === 'a') { await delay(700); return page([athlete(1, 'Resposta Antiga')]); }
      if (q === 'ab') return page([athlete(2, 'Resposta Nova')]);
      return page([athlete(3, 'Primeira Carga')]);
    }));
    render(<AthleteList />);
    await screen.findByText('Primeira Carga');
    const box = screen.getByLabelText('Buscar por nome');
    fireEvent.change(box, { target: { value: 'a' } });
    await new Promise((r) => setTimeout(r, 450)); // a busca "a" já saiu e está lenta
    fireEvent.change(box, { target: { value: 'ab' } });
    expect(await screen.findByText('Resposta Nova')).toBeInTheDocument();
    await new Promise((r) => setTimeout(r, 800)); // a resposta antiga chega agora
    expect(screen.queryByText('Resposta Antiga')).toBeNull();
    expect(screen.getByText('Resposta Nova')).toBeInTheDocument();
  });
  it('trocar a busca ou o filtro reinicia a paginação: sem cursor e sem itens da lista anterior', async () => {
    const seen: URLSearchParams[] = [];
    server.use(http.get(`${B}/athletes`, ({ request }) => {
      const p = new URL(request.url).searchParams;
      seen.push(p);
      if (p.get('cursor') === 'c2') return page([athlete(2, 'Segunda Página')]);
      if (p.get('status') === 'disabled') return page([athlete(5, 'Desativado Um')]);
      if (p.get('q') === 'x') return page([athlete(4, 'Achado x')], 'c9');
      return page([athlete(1, 'Primeira Página')], 'c2');
    }));
    render(<AthleteList />);
    fireEvent.click(await screen.findByRole('button', { name: 'Carregar mais' }));
    expect(await screen.findByText('Segunda Página')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Buscar por nome'), { target: { value: 'x' } });
    expect(await screen.findByText('Achado x')).toBeInTheDocument();
    expect(screen.queryByText('Primeira Página')).toBeNull();
    expect(screen.queryByText('Segunda Página')).toBeNull();
    expect(seen.find((p) => p.get('q') === 'x')!.has('cursor')).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: 'Carregar mais' })); // cursor c9 da busca
    await waitFor(() => expect(seen.some((p) => p.get('cursor') === 'c9')).toBe(true));
    fireEvent.change(screen.getByLabelText('Estado'), { target: { value: 'disabled' } });
    expect(await screen.findByText('Desativado Um')).toBeInTheDocument();
    expect(seen.filter((p) => p.get('status') === 'disabled').every((p) => !p.has('cursor'))).toBe(true);
  });
  it('"Carregar mais" que falha mostra o aviso e mantém a lista', async () => {
    server.use(http.get(`${B}/athletes`, ({ request }) => (new URL(request.url).searchParams.has('cursor') ? HttpResponse.error() : page([athlete(1)], 'c2'))));
    render(<AthleteList />);
    fireEvent.click(await screen.findByRole('button', { name: 'Carregar mais' }));
    expect(await screen.findByText('Não foi possível carregar mais. Tente de novo.')).toBeInTheDocument();
    expect(screen.getByText('Aluno 1')).toBeInTheDocument();
  });
});
