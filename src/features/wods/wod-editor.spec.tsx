import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { nav } from '@/features/auth';
import { server } from '@/test/msw';
import { apiError, B, cohort, COHORT_ID, ID, META, page, wod } from './test-fixtures';
import { fromWod, type Wod } from './wod-draft';
import { WodEditor, type EditorProps } from './wod-editor';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const saved = wod() as unknown as Wod;
const conv = { blockPosition: 1, movementPosition: 1, exerciseId: ID(1), missingEquipment: 'bike', athletesMissing: 2, conversion: 'Corrida de 200 m' };

beforeEach(() => {
  vi.spyOn(nav, 'goTo').mockImplementation(() => {});
  server.use(http.get(`${B}/cohorts`, () => page([cohort(1), cohort(2)])));
});

function show(over: Partial<EditorProps> = {}) {
  const props: EditorProps = { meta: META, initial: fromWod(saved), wodId: saved.id, conversions: [], onCreated: vi.fn(), onPublished: vi.fn(), ...over };
  render(<WodEditor {...props} />);
  return props;
}
const card = () => screen.getByRole('group', { name: 'Movimento 1 do bloco 1' });
const reps = () => within(card()).getByLabelText('Repetições');
const setReps = (v: string) => fireEvent.change(reps(), { target: { value: v } });
const publishBtn = () => screen.getByRole('button', { name: 'Publicar' });
const trio = () => fireEvent.change(screen.getByLabelText('Modalidade'), { target: { value: 'trio' } });

describe('trio', () => {
  it('20 repetições mostram o erro no campo e desligam "Publicar"; 21 mostram "7 por atleta" e ligam', () => {
    show();
    trio();
    setReps('20');
    expect(screen.getByText('No trio, as repetições precisam ser divisíveis por 3. Use 21 em vez de 20.')).toBeInTheDocument();
    expect(reps()).toHaveAttribute('aria-invalid', 'true');
    expect(publishBtn()).toBeDisabled();
    expect(screen.queryByText(/por atleta/)).toBeNull();
    setReps('21');
    expect(screen.getByText('Divisão: 7 por atleta')).toBeInTheDocument();
    expect(screen.queryByText(/divisíveis por 3/)).toBeNull();
    expect(publishBtn()).toBeEnabled();
  });
  it('o botão desligado diz o motivo por aria-describedby', () => {
    show();
    trio();
    setReps('20');
    expect(publishBtn()).toHaveAccessibleDescription('Para publicar, corrija 1 ponto indicado na tela.');
  });
});

describe('publicar', () => {
  const publishUrl = `${B}/wods/${saved.id}/publish`;
  const seen = () => {
    const calls: { key: string | null; body: unknown }[] = [];
    return { calls, count: () => calls.length };
  };

  it('pede confirmação e a turma, e não envia nada antes de "Confirmar publicação"', async () => {
    const log = seen();
    server.use(http.post(publishUrl, async ({ request }) => { log.calls.push({ key: request.headers.get('idempotency-key'), body: await request.json() }); return HttpResponse.json(wod({ state: 'published', publishedAt: '2026-12-17T12:00:00.000Z' })); }));
    show();
    fireEvent.click(publishBtn());
    const dialog = await screen.findByRole('alertdialog', { name: 'Publicar este WOD?' });
    expect(within(dialog).getByText(/o WOD não muda mais/)).toBeInTheDocument();
    expect(await within(dialog).findByRole('option', { name: 'Turma 1' })).toBeInTheDocument();
    expect(within(dialog).getByRole('option', { name: 'Equipe inteira' })).toBeInTheDocument();
    expect(log.count()).toBe(0);
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancelar' }));
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(log.count()).toBe(0);
  });
  it('confirmar envia a turma escolhida com uma Idempotency-Key em UUID e avisa a tela', async () => {
    const log = seen();
    server.use(http.post(publishUrl, async ({ request }) => { log.calls.push({ key: request.headers.get('idempotency-key'), body: await request.json() }); return HttpResponse.json(wod({ state: 'published' })); }));
    const props = show();
    fireEvent.click(publishBtn());
    const dialog = await screen.findByRole('alertdialog');
    await within(dialog).findByRole('option', { name: 'Turma 2' });
    fireEvent.change(within(dialog).getByLabelText('Turma que vai ver o WOD'), { target: { value: COHORT_ID(2) } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Confirmar publicação' }));
    await waitFor(() => expect(props.onPublished).toHaveBeenCalledTimes(1));
    expect(log.calls).toHaveLength(1);
    expect(log.calls[0]!.key).toMatch(UUID);
    expect(log.calls[0]!.body).toEqual({ cohortId: COHORT_ID(2) });
  });
  it('"Equipe inteira" envia cohortId nulo', async () => {
    const log = seen();
    server.use(http.post(publishUrl, async ({ request }) => { log.calls.push({ key: null, body: await request.json() }); return HttpResponse.json(wod({ state: 'published' })); }));
    const props = show();
    fireEvent.click(publishBtn());
    fireEvent.click(await screen.findByRole('button', { name: 'Confirmar publicação' }));
    await waitFor(() => expect(props.onPublished).toHaveBeenCalled());
    expect(log.calls[0]!.body).toEqual({ cohortId: null });
  });
  it('falha de rede na publicação: o novo clique reenvia a MESMA chave e o WOD é publicado uma vez', async () => {
    const keys: (string | null)[] = [];
    let n = 0;
    server.use(http.post(publishUrl, ({ request }) => { keys.push(request.headers.get('idempotency-key')); return n++ === 0 ? HttpResponse.error() : HttpResponse.json(wod({ state: 'published' })); }));
    const props = show();
    fireEvent.click(publishBtn());
    fireEvent.click(await screen.findByRole('button', { name: 'Confirmar publicação' }));
    expect(await screen.findByText('Não foi possível concluir. Tente de novo.')).toBeInTheDocument();
    expect(props.onPublished).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar publicação' }));
    await waitFor(() => expect(props.onPublished).toHaveBeenCalledTimes(1));
    expect(keys).toHaveLength(2);
    expect(keys[0]).toMatch(UUID);
    expect(keys[1]).toBe(keys[0]);
  });
  it('resposta definitiva de erro: a tentativa seguinte usa chave nova; mudar a turma também troca a chave', async () => {
    const keys: (string | null)[] = [];
    server.use(http.post(publishUrl, ({ request }) => { keys.push(request.headers.get('idempotency-key')); return apiError('WOD_RULE_VIOLATION', 422); }));
    show();
    fireEvent.click(publishBtn());
    fireEvent.click(await screen.findByRole('button', { name: 'Confirmar publicação' }));
    expect(await screen.findByText('O WOD não segue as regras do formato. Confira os movimentos.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar publicação' }));
    await waitFor(() => expect(keys).toHaveLength(2));
    expect(keys[1]).not.toBe(keys[0]);
  });
  it('com mudança não salva, grava o rascunho (PUT) antes de publicar', async () => {
    const order: string[] = [];
    server.use(
      http.put(`${B}/wods/${saved.id}`, () => { order.push('PUT'); return HttpResponse.json(wod({ title: 'Outro título' })); }),
      http.post(publishUrl, () => { order.push('POST'); return HttpResponse.json(wod({ state: 'published' })); }),
    );
    const props = show();
    fireEvent.change(screen.getByLabelText('Título'), { target: { value: 'Outro título' } });
    fireEvent.click(publishBtn());
    expect(await screen.findByText('As mudanças ainda não salvas serão salvas antes de publicar.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar publicação' }));
    await waitFor(() => expect(props.onPublished).toHaveBeenCalled());
    expect(order).toEqual(['PUT', 'POST']);
  });
});

describe('salvar', () => {
  it('rascunho novo: cria (POST) e chama onCreated; nada é enviado com violações', async () => {
    let posted: unknown = null;
    server.use(http.post(`${B}/wods`, async ({ request }) => { posted = await request.json(); return HttpResponse.json(wod(), { status: 201 }); }));
    const props = show({ wodId: null });
    fireEvent.change(screen.getByLabelText('Título'), { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: 'Salvar rascunho' }));
    expect(await screen.findByText('Informe o título do WOD.')).toBeInTheDocument();
    expect(screen.getByText('Corrija os pontos indicados na tela para salvar.')).toBeInTheDocument();
    expect(posted).toBeNull();
    fireEvent.change(screen.getByLabelText('Título'), { target: { value: 'Treino novo' } });
    fireEvent.click(screen.getByRole('button', { name: 'Salvar rascunho' }));
    await waitFor(() => expect(props.onCreated).toHaveBeenCalledTimes(1));
    expect(posted).toMatchObject({ title: 'Treino novo', format: 'for_time', modality: 'solo', pairSplit: null, cohortId: null });
  });
  it('rascunho existente: troca a estrutura (PUT), avisa e relê as sugestões', async () => {
    let gets = 0;
    server.use(
      http.put(`${B}/wods/${saved.id}`, () => HttpResponse.json(wod())),
      http.get(`${B}/wods/${saved.id}`, () => { gets += 1; return HttpResponse.json({ wod: wod(), conversions: [] }); }),
    );
    show({ conversions: [conv] });
    fireEvent.click(screen.getByRole('button', { name: 'Salvar rascunho' }));
    expect(await screen.findByText('Rascunho salvo.')).toBeInTheDocument();
    await waitFor(() => expect(gets).toBe(1));
    await waitFor(() => expect(screen.queryByText('2 alunos sem Bicicleta ergométrica.')).toBeNull());
  });
  it('violação do servidor (R10) aparece no campo do exercício', async () => {
    server.use(http.put(`${B}/wods/${saved.id}`, () => apiError('WOD_RULE_VIOLATION', 422, [{ rule: 'R10', path: 'blocks.0.movements.0.exerciseId' }])));
    show();
    fireEvent.click(screen.getByRole('button', { name: 'Salvar rascunho' }));
    expect(await screen.findByText('Este exercício não está disponível. Escolha outro.')).toBeInTheDocument();
    expect(screen.getByText('O WOD não segue as regras do formato. Confira os movimentos.')).toBeInTheDocument();
  });
  it('WOD já publicado por outra aba: mostra o aviso de duplicar', async () => {
    server.use(http.put(`${B}/wods/${saved.id}`, () => apiError('WOD_NOT_EDITABLE', 409)));
    show();
    fireEvent.click(screen.getByRole('button', { name: 'Salvar rascunho' }));
    expect(await screen.findByText('Este WOD já foi publicado. Duplique para editar.')).toBeInTheDocument();
  });
});

describe('escalada e sugestão de conversão', () => {
  it('mostra quantos alunos não têm o equipamento (sem nomes); "Aceitar" preenche o texto da escalada e abre a aba', () => {
    show({ conversions: [conv] });
    const hint = screen.getByRole('group', { name: 'Sugestão de escalada: Bicicleta ergométrica' });
    expect(hint).toHaveTextContent('2 alunos sem Bicicleta ergométrica.');
    expect(hint).toHaveTextContent('Sugestão: Corrida de 200 m.');
    fireEvent.click(within(hint).getByRole('button', { name: 'Aceitar' }));
    expect(within(card()).getByRole('tab', { name: 'Escalada' })).toHaveAttribute('aria-selected', 'true');
    expect(within(card()).getByLabelText('Texto da escalada')).toHaveValue('Corrida de 200 m');
    expect(screen.getByText('O texto da escalada foi preenchido.')).toBeInTheDocument();
  });
  it('"Ignorar" tira o aviso; sem conversão pronta não há botão "Aceitar"', () => {
    show({ conversions: [{ ...conv, conversion: null }] });
    const hint = screen.getByRole('group', { name: /Sugestão de escalada/ });
    expect(hint).toHaveTextContent('Sem sugestão pronta. Escreva a escalada à mão.');
    expect(within(hint).queryByRole('button', { name: 'Aceitar' })).toBeNull();
    fireEvent.click(within(hint).getByRole('button', { name: 'Ignorar' }));
    expect(screen.queryByRole('group', { name: /Sugestão de escalada/ })).toBeNull();
  });
  it('a sugestão de outro exercício na mesma posição não aparece', () => {
    show({ conversions: [{ ...conv, exerciseId: ID(2) }] });
    expect(screen.queryByRole('group', { name: /Sugestão de escalada/ })).toBeNull();
  });
  it('as abas respondem às setas do teclado', () => {
    show();
    const rx = within(card()).getByRole('tab', { name: 'Rx' });
    rx.focus();
    fireEvent.keyDown(rx, { key: 'ArrowRight' });
    expect(within(card()).getByRole('tab', { name: 'Escalada' })).toHaveAttribute('aria-selected', 'true');
    expect(within(card()).getByRole('tab', { name: 'Escalada' })).toHaveFocus();
    expect(within(card()).getByLabelText('Texto da escalada')).toBeVisible();
  });
});

describe('blocos e movimentos', () => {
  it('um bloco aceita até 12 movimentos', () => {
    show();
    for (let i = 0; i < 11; i += 1) fireEvent.click(screen.getByRole('button', { name: 'Adicionar movimento ao bloco 1' }));
    expect(screen.getByRole('button', { name: 'Adicionar movimento ao bloco 1' })).toBeDisabled();
  });
  it('o limite da página (R07) avisa ao passar de 13', () => {
    show();
    fireEvent.click(screen.getByRole('button', { name: 'Adicionar bloco' }));
    for (let i = 0; i < 11; i += 1) fireEvent.click(screen.getByRole('button', { name: 'Adicionar movimento ao bloco 1' }));
    for (let i = 0; i < 2; i += 1) fireEvent.click(screen.getByRole('button', { name: 'Adicionar movimento ao bloco 2' }));
    expect(screen.getByText('O WOD aceita no máximo 13 movimentos.')).toBeInTheDocument();
    expect(publishBtn()).toBeDisabled();
  });
  it('não remove o último movimento do bloco nem o último bloco', () => {
    show();
    expect(screen.queryByRole('button', { name: /Remover o movimento/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /Remover o bloco/ })).toBeNull();
  });
});
