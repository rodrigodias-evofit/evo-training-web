import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { nav } from '@/features/auth';
import { server } from '@/test/msw';
import { ReviewShell } from './review-shell';
import { sessionFlag } from './session-flag';
import { apiError, B, item, pendingItem, validation, version, VID } from './test-fixtures';
import { serve, type Calls } from './test-server';

let goTo: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  sessionStorage.clear();
  sessionFlag.ending = false;
  goTo = vi.spyOn(nav, 'goTo').mockImplementation(() => {});
});
const NEW = (n: number) => `0190a000-0000-7000-8000-00000000${String(900 + n).padStart(4, '0')}`;
const URL_PUT = `${B}/week-versions/${VID}/content`;
const URL_DEC = `${B}/week-versions/${VID}/change-decisions`;
const URL_GET = `${B}/week-versions/${VID}`;
const open = async () => {
  render(<ReviewShell versionId={VID} />);
  await screen.findByRole('tabpanel');
  await screen.findByRole('heading', { name: /^Erros que bloqueiam a aprovação/ });
};
const save = () => fireEvent.click(screen.getByRole('button', { name: 'Salvar semana' }));
/** Abre o editor do item, troca as séries e aplica ao rascunho. */
async function editSets(name: string, sets: string) {
  fireEvent.click(await screen.findByRole('button', { name: `Editar ${name}` }));
  fireEvent.change(screen.getByLabelText('Séries'), { target: { value: sets } });
  fireEvent.click(screen.getByRole('button', { name: 'Aplicar ao rascunho' }));
}
const record = (calls: Calls, next: () => Response) => http.put(URL_PUT, async ({ request }) => {
  calls.puts.push({ headers: request.headers, body: await request.json() as Calls['puts'][number]['body'] });
  return next();
});
const saved = (revision: number, items: ReturnType<typeof item>[]) => HttpResponse.json({ revision, validation: validation(), version: version({ revision }, items) });

describe('revisão da semana: editar e salvar', () => {
  it('salvar envia a árvore inteira com If-Match e Idempotency-Key, e passa a usar a versão devolvida (ids novos)', async () => {
    const calls = serve();
    server.use(record(calls, () => saved(4, [item(1, { id: NEW(1), sets: 4 }), item(2, { id: NEW(2) })])));
    await open();
    await editSets('Exercício 1', '4');
    expect(screen.getByText('Você tem alterações que ainda não foram salvas.')).toBeInTheDocument();
    save();
    expect(await screen.findByText('Semana salva. Revisão 4.')).toBeInTheDocument();
    expect(calls.puts).toHaveLength(1);
    expect(calls.puts[0]!.headers.get('if-match')).toBe('3');
    expect(calls.puts[0]!.headers.get('idempotency-key')).toMatch(/^[0-9a-f-]{36}$/);
    expect(calls.puts[0]!.body.days).toHaveLength(2);
    expect(calls.puts[0]!.body.days[0]!.blocks[0]!.items[0]).toMatchObject({ id: item(1).id, sets: 4, changeKeep: true });
    expect(screen.queryByText('Você tem alterações que ainda não foram salvas.')).toBeNull();
    expect(screen.getByRole('button', { name: `Editar Exercício 1` })).toBeInTheDocument();
    // o item agora tem o id novo: a violação de um id velho não leva a lugar nenhum, e a próxima gravação usa a revisão 4
    await editSets('Exercício 1', '5');
    server.use(record(calls, () => saved(5, [item(1, { id: NEW(3), sets: 5 }), item(2)])));
    save();
    await screen.findByText('Semana salva. Revisão 5.');
    expect(calls.puts[1]!.headers.get('if-match')).toBe('4');
    expect(calls.puts[1]!.body.days[0]!.blocks[0]!.items[0]!.id).toBe(NEW(1));
  });
  it('conflito de revisão: nada se perde, a tela mostra o que mudou do outro lado e a pessoa escolhe', async () => {
    const calls = serve();
    let gets = 0;
    const theirs = version({ revision: 5 }, [item(1, { id: NEW(1), sets: 6 }), item(2, { id: NEW(2) })]);
    server.use(
      http.get(URL_GET, () => { gets += 1; return HttpResponse.json(gets === 1 ? version() : theirs); }),
      record(calls, () => apiError('REVISION_CONFLICT', 409, [{ currentRevision: 5, currentState: 'draft', updatedAt: '2026-12-17T13:00:00.000Z' }])),
    );
    await open();
    await editSets('Exercício 1', '4');
    save();
    const panel = await screen.findByRole('alert', { name: /A semana foi alterada em outra tela/ });
    expect(within(panel).getByText('Agora, do outro lado')).toBeInTheDocument();
    expect(within(panel).getByText(/6 x 10/)).toBeInTheDocument(); // o que mudou do outro lado
    expect(within(panel).getByText(/Exercício 1 · 3 x 10/)).toBeInTheDocument(); // o que havia na versão aberta
    expect(screen.getByText(/4 x 10/, { selector: 'p' })).toBeInTheDocument(); // o texto da pessoa continua na tela
    expect((within(panel).getByLabelText('O seu texto, em texto simples') as HTMLTextAreaElement).value).toContain('Exercício 1 · 4 x 10');
    expect(screen.getByText('Você tem alterações que ainda não foram salvas.')).toBeInTheDocument();
    fireEvent.click(within(panel).getByRole('button', { name: 'Manter o meu texto sobre a versão atual' }));
    expect(screen.getByText('Seu texto foi mantido sobre a versão atual. Confira e salve.')).toBeInTheDocument();
    expect(screen.getByText(/4 x 10/, { selector: 'p' })).toBeInTheDocument();
    expect(screen.getByText(/Revisão 5/)).toBeInTheDocument();
    server.use(record(calls, () => saved(6, [item(1, { id: NEW(3), sets: 4 }), item(2)])));
    save();
    await screen.findByText('Semana salva. Revisão 6.');
    expect(calls.puts[1]!.headers.get('if-match')).toBe('5');
    expect(calls.puts[1]!.body.days[0]!.blocks[0]!.items[0]).toMatchObject({ id: NEW(1), sets: 4 }); // o texto foi mantido, com o id novo
  });
  it('conflito: "Usar a versão do outro lado" pede confirmação antes de apagar o texto', async () => {
    const calls = serve();
    let gets = 0;
    server.use(
      http.get(URL_GET, () => { gets += 1; return HttpResponse.json(gets === 1 ? version() : version({ revision: 5 }, [item(1, { id: NEW(1), sets: 6 }), item(2, { id: NEW(2) })])); }),
      record(calls, () => apiError('REVISION_CONFLICT', 409)),
    );
    await open();
    await editSets('Exercício 1', '4');
    save();
    fireEvent.click(await screen.findByRole('button', { name: 'Usar a versão do outro lado' }));
    expect(screen.getByText(/Isto apaga o que você digitou/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Voltar' }));
    expect(screen.getByText(/4 x 10/, { selector: 'p' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Usar a versão do outro lado' }));
    fireEvent.click(screen.getByRole('button', { name: 'Sim, usar a do outro lado' }));
    expect(await screen.findByText(/6 x 10/, { selector: 'p' })).toBeInTheDocument();
    expect(screen.queryByText('Você tem alterações que ainda não foram salvas.')).toBeNull();
  });
  it('queda de rede ao salvar: o texto continua na tela e a nova tentativa reenvia a mesma chave', async () => {
    const calls = serve();
    let drop = true;
    server.use(http.put(URL_PUT, async ({ request }) => {
      calls.puts.push({ headers: request.headers, body: await request.json() as Calls['puts'][number]['body'] });
      return drop ? HttpResponse.error() : saved(4, [item(1, { id: NEW(1), sets: 4 }), item(2, { id: NEW(2) })]);
    }));
    await open();
    await editSets('Exercício 1', '4');
    save();
    expect(await screen.findByText(/O que você digitou continua na tela\./)).toBeInTheDocument();
    expect(screen.getByText(/4 x 10/, { selector: 'p' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Salvar semana' })).toBeEnabled();
    drop = false;
    save();
    await screen.findByText('Semana salva. Revisão 4.');
    expect(calls.puts[0]!.headers.get('idempotency-key')).toBe(calls.puts[1]!.headers.get('idempotency-key'));
  });
  it('sessão encerrada ao salvar: leva ao login e guarda o texto neste aparelho para restaurar', async () => {
    serve();
    server.use(http.put(URL_PUT, () => apiError('AUTH_SESSION_REVOKED', 401)));
    await open();
    await editSets('Exercício 1', '4');
    save();
    await waitFor(() => expect(goTo).toHaveBeenCalledWith('/login/expired?motivo=revogada'));
    expect(sessionStorage.getItem(`evo.week-review.draft.${VID}`)).toContain('"sets":4');
    const closing = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(closing);
    expect(closing.defaultPrevented).toBe(false); // a sessão acabou e o texto já está guardado: o navegador não precisa perguntar
    document.body.innerHTML = '';
    server.use(http.put(URL_PUT, () => saved(4, [item(1), item(2)])));
    await open();
    expect(await screen.findByText('Há alterações não salvas deste aparelho.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Restaurar o que eu digitei' }));
    expect(screen.getByText(/4 x 10/, { selector: 'p' })).toBeInTheDocument();
  });
  it('sair com alteração não salva pede confirmação; o navegador também avisa ao fechar', async () => {
    serve();
    await open();
    const clean = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(clean);
    expect(clean.defaultPrevented).toBe(false);
    await editSets('Exercício 1', '4');
    const closing = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(closing);
    expect(closing.defaultPrevented).toBe(true);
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
  });
  it('enquanto a IA gera, a edição fica travada e explicada; ao terminar, libera sozinha', async () => {
    serve();
    let gets = 0;
    server.use(http.get(URL_GET, () => {
      gets += 1;
      return HttpResponse.json(gets < 3 ? version({ generation: { status: 'running', failureCode: null, finishedAt: null } }) : version());
    }));
    render(<ReviewShell versionId={VID} />);
    await screen.findByRole('tabpanel');
    expect(screen.getByText('A IA está montando esta semana.')).toBeInTheDocument();
    expect(screen.getByText(/A edição fica travada até a IA terminar/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Editar / })).toBeNull();
    expect(screen.getByRole('button', { name: 'Salvar semana' })).toBeDisabled();
    expect(await screen.findByRole('button', { name: 'Editar Exercício 1' }, { timeout: 6000 })).toBeInTheDocument();
    expect(screen.queryByText('A IA está montando esta semana.')).toBeNull();
  }, 10000);
  it('o editor aplica ao rascunho sem redesenhar a semana: digitar não mexe no DOM do dia', async () => {
    serve();
    await open();
    fireEvent.click(screen.getByRole('button', { name: 'Editar Exercício 1' }));
    const panel = screen.getByRole('tabpanel', { hidden: true });
    const seen: MutationRecord[] = [];
    const watcher = new MutationObserver((r) => seen.push(...r));
    watcher.observe(panel, { subtree: true, childList: true, characterData: true, attributes: true });
    const sets = screen.getByLabelText('Séries');
    for (const v of ['4', '45', '4', '5', '']) fireEvent.change(sets, { target: { value: v } });
    fireEvent.change(screen.getByLabelText('Nota para o aluno'), { target: { value: 'respire fundo' } });
    await Promise.resolve();
    watcher.disconnect();
    expect(seen).toHaveLength(0);
  });
  it('o editor valida a faixa e mostra o aviso de saúde da nota com contador', async () => {
    serve();
    await open();
    fireEvent.click(screen.getByRole('button', { name: 'Editar Exercício 1' }));
    expect(screen.getByText(/Não escreva aqui informação de saúde\./)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Nota para o aluno'), { target: { value: 'abc' } });
    expect(screen.getByText('3 de 120 caracteres')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Séries'), { target: { value: '25' } });
    fireEvent.click(screen.getByRole('button', { name: 'Aplicar ao rascunho' }));
    expect(screen.getByText('Informe um número inteiro de 1 a 20.')).toBeInTheDocument();
    expect(screen.getByLabelText('Séries')).toHaveFocus();
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });
  it('cancelar o editor com texto mudado pede confirmação', async () => {
    serve();
    await open();
    fireEvent.click(screen.getByRole('button', { name: 'Editar Exercício 1' }));
    fireEvent.change(screen.getByLabelText('Séries'), { target: { value: '4' } });
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
    expect(screen.getByText('Descartar as mudanças deste item?')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Continuar editando' }));
    expect(screen.getByLabelText('Séries')).toHaveValue('4');
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
    fireEvent.click(screen.getByRole('button', { name: 'Sim, descartar' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.queryByText('Você tem alterações que ainda não foram salvas.')).toBeNull();
  });
});

describe('revisão da semana: decisões sobre as mudanças da IA', () => {
  const decided = (n: number, state: 'confirmed' | 'reverted') => HttpResponse.json({
    revision: 4, pending: [], validation: validation(),
    version: version({ revision: 4 }, Array.from({ length: n }, (_, i) => item(i + 1, { id: NEW(i + 1), loadKind: 'pct_1rm', loadValue: 80, change: { field: 'pct_1rm', from: 78, to: 80, state } }))),
  });
  it('mostra "Antes → Agora" e a quantidade; "Confirmar" por item chama a rota 54 e atualiza o item', async () => {
    const calls = serve({ version: version({}, [pendingItem(1), item(2)]), validation: validation([], [], { pendingChangeCount: 1 }) });
    server.use(http.put(URL_DEC, async ({ request }) => { calls.decisions.push({ headers: request.headers, body: await request.json() as Calls['decisions'][number]['body'] }); return decided(1, 'confirmed'); }));
    await open();
    expect(screen.getByText('Mudanças da IA para decidir (1)')).toBeInTheDocument();
    expect(screen.getAllByText('Antes: 78 % → Agora: 80 %').length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar a mudança de Exercício 1' }));
    expect(await screen.findByText('Nenhuma mudança da IA para decidir.')).toBeInTheDocument();
    expect(calls.decisions[0]!.body).toEqual({ decisions: [{ itemId: pendingItem(1).id, decision: 'confirm' }] });
    expect(calls.decisions[0]!.headers.get('if-match')).toBe('3');
    expect(screen.getByText('Mudança confirmada')).toBeInTheDocument();
    expect(screen.getByText(/Revisão 4/)).toBeInTheDocument();
  });
  it('em lote: mostra a quantidade, pede confirmação e envia todas as decisões de uma vez', async () => {
    const calls = serve({ version: version({}, [pendingItem(1), pendingItem(2)]), validation: validation([], [], { pendingChangeCount: 2 }) });
    server.use(http.put(URL_DEC, async ({ request }) => { calls.decisions.push({ headers: request.headers, body: await request.json() as Calls['decisions'][number]['body'] }); return decided(2, 'reverted'); }));
    await open();
    fireEvent.click(screen.getByRole('button', { name: 'Reverter todas (2)' }));
    expect(screen.getByText(/Reverter 2 mudanças\?/)).toBeInTheDocument();
    expect(calls.decisions).toHaveLength(0);
    fireEvent.click(screen.getByRole('button', { name: 'Sim' }));
    await screen.findByText('2 decisões gravadas.');
    expect(calls.decisions[0]!.body.decisions).toEqual([{ itemId: pendingItem(1).id, decision: 'revert' }, { itemId: pendingItem(2).id, decision: 'revert' }]);
  });
  it('item já decidido em outra tela: avisa, recarrega e não perde nada', async () => {
    serve({ version: version({}, [pendingItem(1)]), validation: validation([], [], { pendingChangeCount: 1 }) });
    server.use(http.put(URL_DEC, () => apiError('CHANGE_NOT_PENDING', 409, [{ itemIds: [pendingItem(1).id] }])));
    await open();
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar a mudança de Exercício 1' }));
    expect(await screen.findByText('Esta mudança já foi decidida. A tela foi atualizada.')).toBeInTheDocument();
  });
  it('com alteração não salva, as decisões ficam travadas e a tela explica', async () => {
    serve({ version: version({}, [pendingItem(1), item(2)]), validation: validation([], [], { pendingChangeCount: 1 }) });
    await open();
    await editSets('Exercício 2', '4');
    expect(screen.getByText('Salve ou descarte as suas alterações antes de decidir.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Confirmar todas (1)' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Confirmar a mudança de Exercício 1' })).toBeDisabled();
  });
  it('a mudança pendente não some por omissão: o item continua na lista depois de remover outro', async () => {
    serve({ version: version({}, [pendingItem(1), item(2)]), validation: validation([], [], { pendingChangeCount: 1 }) });
    await open();
    fireEvent.click(screen.getByRole('button', { name: 'Remover Exercício 2' }));
    expect(screen.getByText('Mudanças da IA para decidir (1)')).toBeInTheDocument();
  });
});
