import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { nav } from '@/features/auth';
import { server } from '@/test/msw';
import { NewWeekForm } from './NewWeekForm';
import { apiError, ATHLETE, B, options, UUID } from './test-fixtures';

let goTo: ReturnType<typeof vi.spyOn>;
beforeEach(() => { goTo = vi.spyOn(nav, 'goTo').mockImplementation(() => {}); });

const serve = (o: Record<string, unknown> = options()) => server.use(http.get(`${B}/athletes/${ATHLETE}/weeks/intent-options`, () => HttpResponse.json(o)));
const created = (n = 3) => HttpResponse.json({ weekId: `0190a000-0000-7000-8000-0000000b100${n}`, versionId: `0190a000-0000-7000-8000-0000000b000${n}`, aiRequestId: null }, { status: 202 });
const create = () => screen.getByRole('button', { name: 'Criar' });
async function fill(intent = 'segurar', date = '2026-12-28') {
  fireEvent.change(await screen.findByLabelText('Data de início'), { target: { value: date } });
  fireEvent.change(await screen.findByRole('combobox', { name: 'Objetivo da semana' }), { target: { value: intent } });
}

describe('nova semana: formulário', () => {
  it('"Criar" só habilita com data e intenção; envia o corpo certo com Idempotency-Key e abre a semana nova', async () => {
    serve();
    const sent: { body: unknown; key: string | null }[] = [];
    server.use(http.post(`${B}/athletes/${ATHLETE}/weeks`, async ({ request }) => { sent.push({ body: await request.json(), key: request.headers.get('idempotency-key') }); return created(); }));
    render(<NewWeekForm athleteId={ATHLETE} />);
    await screen.findByLabelText('Data de início');
    expect(create()).toBeDisabled();
    fireEvent.change(screen.getByLabelText('Data de início'), { target: { value: '2026-12-28' } });
    const picker = await screen.findByRole('combobox', { name: 'Objetivo da semana' });
    expect(picker).toHaveValue('');
    expect(create()).toBeDisabled(); // sem intenção
    fireEvent.change(picker, { target: { value: 'segurar' } });
    expect(create()).toBeEnabled();
    fireEvent.click(screen.getByRole('radio', { name: 'Proposta da IA' }));
    fireEvent.click(create());
    await waitFor(() => expect(goTo).toHaveBeenCalledWith('/weeks/0190a000-0000-7000-8000-0000000b0003'));
    expect(sent).toHaveLength(1);
    expect(sent[0]!.body).toEqual({ startDate: '2026-12-28', intent: 'segurar', startedFrom: 'ai' });
    expect(sent[0]!.key).toMatch(UUID);
  });

  it('a recomendada vem primeiro, destacada e com a razão; a intenção recusada fica desabilitada com o motivo', async () => {
    serve();
    render(<NewWeekForm athleteId={ATHLETE} />);
    const intents = (await screen.findAllByRole('option')).slice(1);
    expect(intents).toHaveLength(7);
    expect(intents[0]).toHaveAccessibleName(/Segurar/);
    expect(intents[0]).toHaveAccessibleName(/recomendado/);
    expect(screen.getByText('Depois de uma semana de progressão, segure a carga.')).toBeInTheDocument();
    expect(screen.getByRole('option', { name: /Pico/ })).toBeDisabled();
    expect(screen.getByText('O pico exige marca de 1RM.')).toBeInTheDocument();
  });

  it('"Da semana anterior" fica desabilitado sem semana anterior publicada', async () => {
    serve(options({ previousPublished: null }));
    render(<NewWeekForm athleteId={ATHLETE} />);
    expect(await screen.findByRole('radio', { name: 'Da semana anterior' })).toBeDisabled();
    expect(screen.getByText('Não há semana publicada antes desta data.')).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: 'Em branco' })).toBeChecked();
  });

  it('a caixa de restrições só aparece quando a API pede, bloqueia o botão e vai no corpo; a tela não fala de lesão', async () => {
    serve(options({ restrictionConfirmRequired: true }));
    const bodies: unknown[] = [];
    server.use(http.post(`${B}/athletes/${ATHLETE}/weeks`, async ({ request }) => { bodies.push(await request.json()); return created(); }));
    render(<NewWeekForm athleteId={ATHLETE} />);
    await fill();
    expect(create()).toBeDisabled();
    fireEvent.click(screen.getByRole('checkbox', { name: 'Confirmei com o aluno as restrições dele' }));
    expect(create()).toBeEnabled();
    expect(document.body.textContent).not.toMatch(/les(ã|a)o/i);
    fireEvent.click(create());
    await waitFor(() => expect(bodies).toHaveLength(1));
    expect(bodies[0]).toMatchObject({ restrictionConfirmed: true });
  });

  it('sem a exigência, não mostra a caixa e não manda o campo', async () => {
    serve();
    const bodies: unknown[] = [];
    server.use(http.post(`${B}/athletes/${ATHLETE}/weeks`, async ({ request }) => { bodies.push(await request.json()); return created(); }));
    render(<NewWeekForm athleteId={ATHLETE} />);
    await fill();
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
    fireEvent.click(create());
    await waitFor(() => expect(bodies).toHaveLength(1));
    expect(bodies[0]).not.toHaveProperty('restrictionConfirmed');
  });

  it('ficha incompleta: avisa quais campos faltam, leva à ficha e bloqueia o botão', async () => {
    serve(options({ profileMissing: ['goal', 'daysPerWeek'] }));
    render(<NewWeekForm athleteId={ATHLETE} />);
    await fill();
    expect(screen.getByText('O perfil do aluno está incompleto: faltam objetivo, dias por semana.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Abrir a ficha do aluno' })).toHaveAttribute('href', `/athletes/${ATHLETE}/profile`);
    expect(create()).toBeDisabled();
  });
});

describe('nova semana: Idempotency-Key e clique duplo', () => {
  it('clique duplo envia um só pedido', async () => {
    serve();
    let calls = 0;
    let release: () => void = () => {};
    const gate = new Promise<void>((r) => { release = r; });
    server.use(http.post(`${B}/athletes/${ATHLETE}/weeks`, async () => { calls += 1; await gate; return created(); }));
    render(<NewWeekForm athleteId={ATHLETE} />);
    await fill();
    const button = create();
    fireEvent.click(button);
    fireEvent.click(button);
    fireEvent.submit(button.closest('form')!);
    await waitFor(() => expect(calls).toBe(1));
    release();
    await waitFor(() => expect(goTo).toHaveBeenCalledTimes(1));
    expect(calls).toBe(1);
  });

  it('falha de rede e novo toque reenviam a MESMA chave; o servidor não cria dois pedidos', async () => {
    serve();
    const keys: (string | null)[] = [];
    let n = 0;
    server.use(http.post(`${B}/athletes/${ATHLETE}/weeks`, ({ request }) => { keys.push(request.headers.get('idempotency-key')); return n++ === 0 ? HttpResponse.error() : created(); }));
    render(<NewWeekForm athleteId={ATHLETE} />);
    await fill();
    fireEvent.click(create());
    expect(await screen.findByText('Não foi possível concluir. Tente de novo.')).toBeInTheDocument();
    fireEvent.click(create());
    await waitFor(() => expect(goTo).toHaveBeenCalledTimes(1));
    expect(keys).toHaveLength(2);
    expect(keys[0]).toMatch(UUID);
    expect(keys[1]).toBe(keys[0]);
  });

  it('erro 500 também reenvia a mesma chave; mudar a intenção depois da falha usa chave nova', async () => {
    serve();
    const keys: (string | null)[] = [];
    let n = 0;
    server.use(http.post(`${B}/athletes/${ATHLETE}/weeks`, ({ request }) => { keys.push(request.headers.get('idempotency-key')); return n++ < 2 ? apiError('INTERNAL', 500) : created(); }));
    render(<NewWeekForm athleteId={ATHLETE} />);
    await fill();
    fireEvent.click(create());
    await screen.findByRole('alert');
    fireEvent.click(create());
    await waitFor(() => expect(keys).toHaveLength(2));
    await waitFor(() => expect(create()).toBeEnabled());
    fireEvent.change(screen.getByRole('combobox', { name: 'Objetivo da semana' }), { target: { value: 'renovar' } });
    fireEvent.click(create());
    await waitFor(() => expect(goTo).toHaveBeenCalledTimes(1));
    expect(keys[1]).toBe(keys[0]);
    expect(keys[2]).not.toBe(keys[1]);
  });

  it('uma recusa de regra (409) solta a chave: o próximo envio com os mesmos dados usa chave nova', async () => {
    serve();
    const keys: (string | null)[] = [];
    let n = 0;
    server.use(http.post(`${B}/athletes/${ATHLETE}/weeks`, ({ request }) => { keys.push(request.headers.get('idempotency-key')); return n++ === 0 ? apiError('WEEK_OVERLAP', 409, [{ weekId: 'x', startDate: '2026-12-21' }]) : created(); }));
    render(<NewWeekForm athleteId={ATHLETE} />);
    await fill();
    fireEvent.click(create());
    expect(await screen.findByText(/Já existe uma semana a menos de 7 dias desta data\. A semana em conflito começa em 21\/12\/2026\./)).toBeInTheDocument();
    fireEvent.click(create());
    await waitFor(() => expect(goTo).toHaveBeenCalledTimes(1));
    expect(keys[1]).not.toBe(keys[0]);
  });
});

describe('nova semana: textos das recusas da rota 48', () => {
  it.each([
    ['PROFILE_INCOMPLETE', 422, [{ missing: ['level', 'minutesPerSession'] }], 'O perfil do aluno está incompleto: faltam nível, minutos por sessão.'],
    ['RESTRICTION_CONFIRM_REQUIRED', 409, [], 'Confirme com o aluno as restrições dele para continuar.'],
    ['AI_BUDGET_EXCEEDED', 402, [], 'Limite de IA atingido.'],
    ['AI_USER_LIMIT', 429, [], 'Você pediu muitas propostas. Tente de novo mais tarde.'],
    ['WEEK_RULE_VIOLATION', 422, [{ intent: 'segurar', reason: 'PEAK_AFTER_PEAK' }], 'Pico não pode seguir pico.'],
    ['VALIDATION_FAILED', 422, [{ field: 'startedFrom' }], 'Não há semana publicada antes desta data para copiar. Escolha outro ponto de partida.'],
  ])('%s', async (code, status, details, text) => {
    serve();
    server.use(http.post(`${B}/athletes/${ATHLETE}/weeks`, () => apiError(code, status, details)));
    render(<NewWeekForm athleteId={ATHLETE} />);
    await fill();
    fireEvent.click(create());
    expect(await screen.findByText(text)).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/les(ã|a)o/i);
  });
});
