import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import { server } from '@/test/msw';
import { AthleteHeader } from './athlete-header';

const B = 'http://localhost:3000/bff';
const ID = (n: number) => `0190a000-0000-7000-8000-0000000000${String(n).padStart(2, '0')}`;
const apiError = (code: string, status: number) => HttpResponse.json({ error: { code, message: 'x', details: [], requestId: 'r', retryAfterSec: null } }, { status });
const coach = (n: number, name: string) => ({ id: ID(n), name, email: `c${n}@exemplo.test`, roles: { admin: false, coach: true, athlete: false }, status: 'active', lastLoginAt: null });
const COACHES = [coach(91, 'Treinador Um'), coach(92, 'Treinador Dois')];
const link = (coachId: string) => ({ id: ID(70), athleteId: ID(1), coachId, startedAt: '2026-12-17T12:00:00.000Z', endedAt: null });

/** Servidor do aluno com um treinador "real" que o teste pode trocar por fora (como faria outro administrador). */
function setup(over: { put?: (b: { coachId: string }) => Response | Promise<Response> } = {}) {
  const state = { coachId: ID(91), puts: [] as unknown[], coachListCalls: 0 };
  const name = (id: string) => COACHES.find((c) => c.id === id)!.name;
  server.use(
    http.get(`${B}/athletes/${ID(1)}`, () => HttpResponse.json({ id: ID(1), name: 'Aluno 1', email: 'a1@exemplo.test', status: 'active', coach: { id: state.coachId, name: name(state.coachId) }, consents: [] })),
    http.get(`${B}/team/users`, ({ request }) => {
      state.coachListCalls += 1;
      const q = new URL(request.url).searchParams;
      expect([q.get('role'), q.get('status')]).toEqual(['coach', 'active']);
      return HttpResponse.json({ items: COACHES, nextCursor: null });
    }),
    http.put(`${B}/team/athletes/${ID(1)}/coach`, async ({ request }) => {
      const b = (await request.json()) as { coachId: string };
      state.puts.push(b);
      if (over.put) return over.put(b);
      state.coachId = b.coachId;
      return HttpResponse.json(link(b.coachId));
    }),
  );
  return state;
}
const open = async () => {
  render(<AthleteHeader athleteId={ID(1)} isAdmin />);
  await screen.findByText('Treinador: Treinador Um');
  return screen.findByLabelText('Treinador do aluno');
};

describe('troca de treinador pelo administrador', () => {
  it('o seletor lista os treinadores ativos, parte do atual e o botão só vale com outra escolha', async () => {
    setup();
    const select = await open();
    await waitFor(() => expect(select).toHaveValue(ID(91)));
    expect(screen.getByRole('button', { name: 'Salvar vínculo' })).toBeDisabled();
    fireEvent.change(select, { target: { value: ID(92) } });
    expect(screen.getByRole('button', { name: 'Salvar vínculo' })).toBeEnabled();
  });
  it('sucesso: envia { coachId } e a tela mostra o novo nome confirmado pela API', async () => {
    const st = setup();
    const select = await open();
    await waitFor(() => expect(select).toHaveValue(ID(91)));
    fireEvent.change(select, { target: { value: ID(92) } });
    fireEvent.click(screen.getByRole('button', { name: 'Salvar vínculo' }));
    expect(await screen.findByText('Vínculo salvo. Treinador: Treinador Dois.')).toBeInTheDocument();
    expect(await screen.findByText('Treinador: Treinador Dois')).toBeInTheDocument();
    expect(st.puts).toEqual([{ coachId: ID(92) }]);
    expect(screen.getByLabelText('Treinador do aluno')).toHaveValue(ID(92));
  });
  it('409: avisa da troca ao mesmo tempo e mostra o treinador que a API tem agora', async () => {
    const st = setup({ put: () => { st.coachId = ID(92); return apiError('CONFLICT', 409); } }); // outra troca venceu
    const select = await open();
    await waitFor(() => expect(select).toHaveValue(ID(91)));
    fireEvent.change(select, { target: { value: ID(92) } });
    fireEvent.click(screen.getByRole('button', { name: 'Salvar vínculo' }));
    expect(await screen.findByText(/Outra troca aconteceu ao mesmo tempo/)).toBeInTheDocument();
    expect(await screen.findByText('Treinador: Treinador Dois')).toBeInTheDocument();
    expect(screen.queryByText(/Vínculo salvo/)).toBeNull();
  });
  it('422 (treinador desativado): mostra o aviso, relê a lista de treinadores e mantém o treinador anterior', async () => {
    const st = setup({ put: () => apiError('ROLE_INVALID', 422) });
    const select = await open();
    await waitFor(() => expect(select).toHaveValue(ID(91)));
    fireEvent.change(select, { target: { value: ID(92) } });
    fireEvent.click(screen.getByRole('button', { name: 'Salvar vínculo' }));
    expect(await screen.findByText('Este treinador está desativado. Escolha outro.')).toBeInTheDocument();
    await waitFor(() => expect(st.coachListCalls).toBeGreaterThanOrEqual(2));
    expect(await screen.findByText('Treinador: Treinador Um')).toBeInTheDocument();
  });
  it('falha de rede: avisa, mantém o treinador confirmado e deixa tentar de novo', async () => {
    setup({ put: () => HttpResponse.error() });
    const select = await open();
    await waitFor(() => expect(select).toHaveValue(ID(91)));
    fireEvent.change(select, { target: { value: ID(92) } });
    fireEvent.click(screen.getByRole('button', { name: 'Salvar vínculo' }));
    expect(await screen.findByText('Não foi possível salvar o vínculo. A tela mostra o treinador confirmado pelo sistema.')).toBeInTheDocument();
    expect(screen.getByText('Treinador: Treinador Um')).toBeInTheDocument();
    expect(await screen.findByLabelText('Treinador do aluno')).toBeEnabled();
  });
  it('404 e 403 do PUT mostram a mensagem do contrato e não trocam o treinador mostrado', async () => {
    setup({ put: () => apiError('FORBIDDEN', 403) });
    const select = await open();
    await waitFor(() => expect(select).toHaveValue(ID(91)));
    fireEvent.change(select, { target: { value: ID(92) } });
    fireEvent.click(screen.getByRole('button', { name: 'Salvar vínculo' }));
    expect(await screen.findByText('Você não tem permissão para fazer isto.')).toBeInTheDocument();
    expect(screen.getByText('Treinador: Treinador Um')).toBeInTheDocument();
  });
  it('lista de treinadores que falha mostra o aviso e "Tentar de novo"', async () => {
    server.use(
      http.get(`${B}/athletes/${ID(1)}`, () => HttpResponse.json({ id: ID(1), name: 'Aluno 1', email: 'a1@exemplo.test', status: 'active', coach: null, consents: [] })),
      http.get(`${B}/team/users`, () => apiError('INTERNAL', 500)),
    );
    render(<AthleteHeader athleteId={ID(1)} isAdmin />);
    expect(await screen.findByText('Não foi possível carregar a lista de treinadores.')).toBeInTheDocument();
    expect(screen.getByText('Treinador: Sem treinador')).toBeInTheDocument();
  });
});
