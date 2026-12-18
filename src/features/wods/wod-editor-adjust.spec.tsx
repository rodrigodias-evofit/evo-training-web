import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { nav } from '@/features/auth';
import { sessionFlag } from '@/features/week-review';
import { clearLocalDrafts } from '@/lib/local-drafts';
import { server } from '@/test/msw';
import { apiError, B, cohort, draft, ID, META, move, page, wod } from './test-fixtures';
import { newBlock, type Wod, type WodDraft, type WodRequest } from './wod-draft';
import { WodEditor, type EditorProps } from './wod-editor';

// Ajustes da HIST-ET-021 na web: subir e descer, trava de saída (L-108), erro na aba escondida e aviso das observações (L-107).
const saved = wod() as unknown as Wod;
const KEY = `evo.wod.draft.${saved.id}`;
let goTo: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  goTo = vi.spyOn(nav, 'goTo').mockImplementation(() => {});
  sessionStorage.clear();
  sessionFlag.ending = false;
  server.use(http.get(`${B}/cohorts`, () => page([cohort(1)])));
});

function show(over: Partial<EditorProps> = {}) {
  const props: EditorProps = { meta: META, initial: draft({}, [move(1)]), wodId: saved.id, conversions: [], onCreated: vi.fn(), onPublished: vi.fn(), ...over };
  const view = render(<WodEditor {...props} />);
  return { props, view };
}
const card = (n = 1, b = 1) => screen.getByRole('group', { name: `Movimento ${n} do bloco ${b}` });
const exerciseOf = (n: number, b = 1) => within(card(n, b)).getByLabelText(`Exercício: Movimento ${n} do bloco ${b}`);
const unload = () => { const e = new Event('beforeunload', { cancelable: true }); window.dispatchEvent(e); return e.defaultPrevented; };
const typeTitle = (v: string) => fireEvent.change(screen.getByLabelText('Título'), { target: { value: v } });
const save = () => fireEvent.click(screen.getByRole('button', { name: 'Salvar rascunho' }));

describe('(a) subir e descer', () => {
  it('o nome do botão diz o que move; subir troca a ordem, o foco fica no botão e o pedido sai na ordem nova', async () => {
    const bodies: WodRequest[] = [];
    server.use(http.put(`${B}/wods/${saved.id}`, async ({ request }) => { bodies.push((await request.json()) as WodRequest); return HttpResponse.json(wod()); }));
    server.use(http.get(`${B}/wods/${saved.id}`, () => HttpResponse.json({ wod: wod(), conversions: [] })));
    show({ initial: draft({}, [move(1, { exerciseName: 'Agachamento' }), move(2, { exerciseName: 'Remada' })]) });
    expect(screen.getByRole('button', { name: 'Subir Agachamento' })).toHaveAttribute('aria-disabled', 'true');
    expect(screen.getByRole('button', { name: 'Descer Remada' })).toHaveAttribute('aria-disabled', 'true');
    const up = screen.getByRole('button', { name: 'Subir Remada' });
    up.focus();
    fireEvent.click(up);
    expect(exerciseOf(1)).toHaveValue(ID(2));
    expect(exerciseOf(2)).toHaveValue(ID(1));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Subir Remada' })).toHaveFocus());
    expect(screen.getByRole('button', { name: 'Subir Remada' })).toHaveAttribute('aria-disabled', 'true'); // agora está no topo
    fireEvent.click(screen.getByRole('button', { name: 'Subir Remada' })); // no topo, nada muda
    expect(exerciseOf(1)).toHaveValue(ID(2));
    save();
    await screen.findByText('Rascunho salvo.');
    expect(bodies[0]!.blocks[0]!.movements.map((x) => x.exerciseId)).toEqual([ID(2), ID(1)]);
  });
  it('"Descer bloco 1" leva o bloco inteiro, com os movimentos, para baixo', async () => {
    const initial: WodDraft = { ...draft(), blocks: [{ ...newBlock(), title: 'Aquecimento', movements: [move(1)] }, { ...newBlock(), title: 'Parte forte', movements: [move(2), move(3)] }] };
    show({ initial });
    expect(screen.getByRole('button', { name: 'Subir bloco 1' })).toHaveAttribute('aria-disabled', 'true');
    fireEvent.click(screen.getByRole('button', { name: 'Descer bloco 1' }));
    expect(within(screen.getByRole('region', { name: 'Bloco 1' })).getByLabelText('Título do bloco')).toHaveValue('Parte forte');
    expect(within(screen.getByRole('region', { name: 'Bloco 2' })).getByLabelText('Título do bloco')).toHaveValue('Aquecimento');
    expect(exerciseOf(1, 2)).toHaveValue(ID(1));
    expect(exerciseOf(2, 1)).toHaveValue(ID(3));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Descer bloco 2' })).toHaveFocus());
  });
  it('com um só bloco e um só movimento não há botão de mover', () => {
    show();
    expect(screen.queryByRole('button', { name: /^Subir|^Descer/ })).toBeNull();
  });
});

describe('(b) sair com o WOD não salvo', () => {
  it('pede confirmação ao trocar de tela; o navegador avisa ao fechar; o texto fica guardado nesta aba e sai junto com a conta', async () => {
    show();
    expect(unload()).toBe(false);
    typeTitle('Treino mudado');
    expect(unload()).toBe(true);
    await waitFor(() => expect(sessionStorage.getItem(KEY)).toContain('Treino mudado'));
    const link = document.createElement('a');
    link.href = '/athletes';
    link.textContent = 'Alunos';
    document.body.append(link);
    fireEvent.click(link);
    expect(await screen.findByRole('heading', { name: 'Sair sem salvar?' })).toBeInTheDocument();
    expect(goTo).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Continuar editando' }));
    expect(screen.queryByRole('heading', { name: 'Sair sem salvar?' })).toBeNull();
    fireEvent.click(link);
    fireEvent.click(await screen.findByRole('button', { name: 'Sair sem salvar' }));
    expect(goTo).toHaveBeenCalledWith('/athletes');
    link.remove();
    clearLocalDrafts(); // o que o botão "Sair" da conta faz
    expect(sessionStorage.getItem(KEY)).toBeNull();
  });
  it('"Sair" da conta (formulário com data-leaves) pergunta com o aviso de que o texto é apagado', async () => {
    show();
    typeTitle('Treino mudado');
    const form = document.createElement('form');
    form.dataset.leaves = 'logout';
    document.body.append(form);
    fireEvent.submit(form);
    expect(await screen.findByText('Você tem alterações que ainda não foram salvas. Se sair da conta agora, elas são apagadas deste aparelho.')).toBeInTheDocument();
    form.remove();
  });
  it('sessão encerrada ao salvar: vai ao login sem a pergunta do navegador e oferece restaurar o texto', async () => {
    server.use(http.put(`${B}/wods/${saved.id}`, () => apiError('AUTH_SESSION_REVOKED', 401)));
    const first = show();
    typeTitle('Texto que não pode sumir');
    save();
    await waitFor(() => expect(goTo).toHaveBeenCalledWith('/login/expired?motivo=revogada'));
    expect(unload()).toBe(false); // a sessão acabou e o texto já está guardado
    expect(sessionStorage.getItem(KEY)).toContain('Texto que não pode sumir');
    first.view.unmount();
    sessionFlag.ending = false;
    show();
    expect(await screen.findByText('Há alterações não salvas deste aparelho.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Restaurar o que eu digitei' }));
    expect(screen.getByLabelText('Título')).toHaveValue('Texto que não pode sumir');
  });
  it('"Descartar" apaga a cópia guardada; cópia igual ao WOD aberto não é oferecida', async () => {
    sessionStorage.setItem(KEY, JSON.stringify({ draft: draft({ title: 'Outro título' }, [move(1)]) }));
    const first = show();
    fireEvent.click(await screen.findByRole('button', { name: 'Descartar' }));
    expect(sessionStorage.getItem(KEY)).toBeNull();
    first.view.unmount();
    sessionStorage.setItem(KEY, JSON.stringify({ draft: draft({}, [move(1)]) }));
    show();
    await waitFor(() => expect(sessionStorage.getItem(KEY)).toBeNull());
    expect(screen.queryByText('Há alterações não salvas deste aparelho.')).toBeNull();
  });
  it('WOD novo: abrir sem mudar nada não trava; depois de criar, a página abre o WOD sem perguntar e a cópia sai do aparelho', async () => {
    server.use(http.post(`${B}/wods`, () => HttpResponse.json(wod(), { status: 201 })));
    const { props } = show({ wodId: null, initial: draft({}, [move(1)]) });
    expect(unload()).toBe(false);
    typeTitle('Treino novo');
    await waitFor(() => expect(sessionStorage.getItem('evo.wod.draft.new')).toContain('Treino novo'));
    save();
    await waitFor(() => expect(props.onCreated).toHaveBeenCalled());
    expect(unload()).toBe(false);
    expect(sessionStorage.getItem('evo.wod.draft.new')).toBeNull();
  });
});

describe('(c) erro na aba escondida', () => {
  const tab = (name: string | RegExp) => within(card()).getByRole('tab', { name });
  it('com a Escalada aberta, o erro de repetições do trio marca a aba Rx com texto; salvar abre a aba e põe o foco no campo', async () => {
    show();
    fireEvent.click(tab('Escalada'));
    fireEvent.change(screen.getByLabelText('Modalidade'), { target: { value: 'trio' } });
    expect(tab('Rx (com erro)')).toHaveAttribute('aria-selected', 'false');
    expect(tab('Escalada')).toBeInTheDocument();
    save();
    await waitFor(() => expect(within(card()).getByLabelText('Repetições')).toHaveFocus());
    expect(tab('Rx (com erro)')).toHaveAttribute('aria-selected', 'true');
  });
  it('movimento sem medida: salvar com a Escalada aberta leva o foco às repetições', async () => {
    show({ initial: draft({}, [move(1, { reps: '' })]) });
    fireEvent.click(tab('Escalada'));
    save();
    await waitFor(() => expect(within(card()).getByLabelText('Repetições')).toHaveFocus());
    expect(tab('Rx (com erro)')).toHaveAttribute('aria-selected', 'true');
  });
  it('erro do servidor no exercício da escalada (R10) marca a aba Escalada e leva o foco ao campo', async () => {
    server.use(http.put(`${B}/wods/${saved.id}`, () => apiError('WOD_RULE_VIOLATION', 422, [{ rule: 'R10', path: 'blocks.0.movements.0.scaledExerciseId' }])));
    show({ initial: draft({}, [move(1, { scaledExerciseId: ID(5), scaledExerciseName: 'Exercício 5' })]) });
    save();
    const field = within(card()).getByLabelText('Exercício: Exercício da escalada (Movimento 1 do bloco 1)');
    await waitFor(() => expect(field).toHaveFocus());
    expect(tab('Escalada (com erro)')).toHaveAttribute('aria-selected', 'true');
    expect(tab('Rx')).toBeInTheDocument();
  });
});

describe('(d) observações e PDF', () => {
  it('o campo diz que as observações não vão para o PDF do treino', () => {
    show();
    expect(screen.getByText('As observações não vão para o PDF do treino.')).toBeInTheDocument();
    expect(screen.getByLabelText('Observações')).toHaveAccessibleDescription('Opcional. Até 300 caracteres. As observações não vão para o PDF do treino.');
  });
});
