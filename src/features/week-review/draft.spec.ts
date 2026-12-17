import { describe, expect, it } from 'vitest';
import { draftAsText, draftReducer, findItem, fromVersion, kgItems, newItem, pendingItems, rebase, signature, summarizeDifference, toBody } from './draft';
import { item, pendingItem, version } from './test-fixtures';

const base = () => fromVersion(version({}, [item(1), pendingItem(2), item(3)]));

describe('rascunho da semana', () => {
  it('toBody leva a árvore inteira: item que existia com id e changeKeep, item novo sem id e sem marca', () => {
    const d = base();
    d[0]!.blocks[0]!.items.push(newItem({ id: '0190a000-0000-7000-8000-00000000f003', name: 'Agachamento livre' }));
    const body = toBody(d);
    const items = body.days[0]!.blocks[0]!.items;
    expect(items.slice(0, 3).every((i) => i.id && i.changeKeep === true)).toBe(true);
    expect(items[3]).not.toHaveProperty('id');
    expect(items[3]!.changeKeep).toBe(false);
    expect(body.days).toHaveLength(2);
    expect(JSON.stringify(body)).not.toMatch(/"change"|exerciseName|origin/); // o cliente não manda marca de mudança nem campo de leitura
  });
  it('um item igual ao lido não torna o rascunho diferente do original; mudar uma série torna', () => {
    const d = base();
    expect(signature(d)).toBe(signature(fromVersion(version({}, [item(1), pendingItem(2), item(3)]))));
    const next = draftReducer(d, { type: 'item', itemKey: item(1).id, patch: { sets: 4 } });
    expect(signature(next)).not.toBe(signature(d));
  });
  it('editar um item mantém a mesma referência dos outros itens, blocos e dias (a linha não é redesenhada)', () => {
    const d = base();
    const next = draftReducer(d, { type: 'item', itemKey: item(1).id, patch: { sets: 4 } });
    expect(next[1]).toBe(d[1]);
    expect(next[0]!.blocks[0]!.items[1]).toBe(d[0]!.blocks[0]!.items[1]);
    expect(next[0]!.blocks[0]!.items[0]).not.toBe(d[0]!.blocks[0]!.items[0]);
  });
  it('mover, remover, acrescentar e achar item', () => {
    let d = base();
    d = draftReducer(d, { type: 'moveItem', itemKey: item(1).id, dir: 1 });
    expect(d[0]!.blocks[0]!.items.map((i) => i.exerciseName)).toEqual(['Exercício 2', 'Exercício 1', 'Exercício 3']);
    d = draftReducer(d, { type: 'moveItem', itemKey: item(3).id, dir: 1 }); // último não sobe nem desce além do fim
    expect(d[0]!.blocks[0]!.items[2]!.exerciseName).toBe('Exercício 3');
    d = draftReducer(d, { type: 'removeItem', itemKey: item(2).id });
    expect(findItem(d, item(2).id)).toBeNull();
    expect(findItem(d, item(1).id)?.day.dayIndex).toBe(1);
    expect(pendingItems(d)).toHaveLength(0);
    d = draftReducer(d, { type: 'addDay', dayIndex: 5 });
    expect(d.map((x) => x.dayIndex)).toEqual([1, 2, 5]);
  });
  it('item com carga em kg é achado, porque a API não aceita gravar kg', () => {
    const d = fromVersion(version({}, [item(1, { loadKind: 'kg', loadValue: 60 })]));
    expect(kgItems(d).map((i) => i.exerciseName)).toEqual(['Exercício 1']);
  });
  it('summarizeDifference compara pelo texto, porque os ids mudam a cada gravação', () => {
    const mine = base();
    const theirs = fromVersion(version({}, [item(1, { id: '0190a000-0000-7000-8000-000000009991', sets: 6 }), item(2, { id: '0190a000-0000-7000-8000-000000009992' }), item(3, { id: '0190a000-0000-7000-8000-000000009993' })]));
    const diff = summarizeDifference(mine, theirs);
    expect(diff).toHaveLength(1);
    expect(diff[0]!.dayIndex).toBe(1);
    expect(diff[0]!.before.some((l) => l.includes('3 x 10'))).toBe(true);
    expect(diff[0]!.after.some((l) => l.includes('6 x 10'))).toBe(true);
    expect(summarizeDifference(mine, base())).toEqual([]);
  });
  it('rebase leva o texto da pessoa para os ids novos e solta o id de item que não existe mais', () => {
    const mine = draftReducer(base(), { type: 'item', itemKey: item(1).id, patch: { note: 'meu texto' } });
    const theirs = fromVersion(version({}, [item(1, { id: '0190a000-0000-7000-8000-000000009991' }), item(3, { id: '0190a000-0000-7000-8000-000000009993' })]));
    const out = rebase(mine, theirs);
    const items = out[0]!.blocks[0]!.items;
    expect(items[0]!.note).toBe('meu texto');
    expect(items[0]!.id).toBe('0190a000-0000-7000-8000-000000009991');
    expect(items[1]!.id).toBeNull(); // o item 2 não existe mais do outro lado: vira item novo
    expect(items[1]!.change).toBeNull();
    expect(items[2]!.id).toBe('0190a000-0000-7000-8000-000000009993');
  });
  it('draftAsText devolve o texto em linhas', () => {
    expect(draftAsText(base())).toMatch(/^Dia 1 · Força\n- Exercício 1 · 3 x 10/);
  });
});
