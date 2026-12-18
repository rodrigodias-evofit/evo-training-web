import { describe, expect, it } from 'vitest';
import { draft, META, move, ID, wod } from './test-fixtures';
import { fromWod, moveBlock, moveMovement, newBlock, nextTrioReps, toRequest, trioFooterPreview, validateWodDraft, withFreshKeys } from './wod-draft';

const formats = META.formats;
const rules = (d: ReturnType<typeof draft>) => validateWodDraft(d, formats).map((v) => `${v.rule} ${v.path}`);
const names = (id: string) => (id === ID(1) ? 'Remada' : id === ID(2) ? 'Agachamento' : 'Outro');

describe('validateWodDraft: trio', () => {
  it('20 repetições no trio reprovam no campo; 21 passam', () => {
    expect(rules(draft({ modality: 'trio' }, [move(1, { reps: '20' })]))).toEqual(['R11 blocks.0.movements.0.reps']);
    expect(rules(draft({ modality: 'trio' }, [move(1, { reps: '21' })]))).toEqual([]);
  });
  it('a regra só vale no trio: 20 repetições passam em solo e em dupla', () => {
    expect(rules(draft({ modality: 'solo' }, [move(1, { reps: '20' })]))).toEqual([]);
    expect(rules(draft({ modality: 'pair', pairSplit: 'free' }, [move(1, { reps: '20' })]))).toEqual([]);
  });
  it('movimento sem repetição (só calorias) não entra na regra do trio', () => {
    expect(rules(draft({ modality: 'trio' }, [move(1, { reps: '', calories: '20' })]))).toEqual([]);
  });
  it('a mensagem sugere o próximo múltiplo de 3', () => {
    expect(nextTrioReps(20)).toBe(21);
    expect(nextTrioReps(21)).toBe(21);
    expect(nextTrioReps(1)).toBe(3);
  });
});

describe('trioFooterPreview', () => {
  it('21 repetições mostram "7 por atleta"', () => {
    expect(trioFooterPreview(draft({ modality: 'trio' }, [move(1, { reps: '21' })]), names)).toBe('7 por atleta');
  });
  it('movimentos com o mesmo valor por atleta dão um número só; valores diferentes dão um por movimento', () => {
    expect(trioFooterPreview(draft({ modality: 'trio' }, [move(1, { reps: '21' }), move(2, { reps: '21' })]), names)).toBe('7 por atleta');
    expect(trioFooterPreview(draft({ modality: 'trio' }, [move(1, { reps: '21' }), move(2, { reps: '15' })]), names)).toBe('Remada: 7 por atleta · Agachamento: 5 por atleta');
  });
  it('não mostra nada com repetição inválida, sem repetição, em solo, e mostra a divisão da dupla', () => {
    expect(trioFooterPreview(draft({ modality: 'trio' }, [move(1, { reps: '20' })]), names)).toBeNull();
    expect(trioFooterPreview(draft({ modality: 'trio' }, [move(1, { reps: '', calories: '9' })]), names)).toBeNull();
    expect(trioFooterPreview(draft({ modality: 'solo' }), names)).toBeNull();
    expect(trioFooterPreview(draft({ modality: 'pair', pairSplit: 'alternate' }), names)).toBe('Dupla: revezam');
    expect(trioFooterPreview(draft({ modality: 'pair', pairSplit: 'free' }), names)).toBe('Dupla: divisão livre');
  });
});

describe('validateWodDraft: limite de página, dupla e formato', () => {
  it('13 movimentos passam; 14 reprovam com R07', () => {
    const mk = (n: number) => Array.from({ length: n }, (_, i) => move(1 + (i % 3)));
    const withMovements = (n: number) => ({ ...draft(), blocks: [{ ...newBlock(), movements: mk(Math.min(n, 12)) }, ...(n > 12 ? [{ ...newBlock(), movements: mk(n - 12) }] : [])] });
    const d13 = withMovements(13);
    const d14 = withMovements(14);
    expect(rules(d13)).toEqual([]);
    expect(rules(d14)).toEqual(['R07 blocks']);
  });
  it('dupla sem divisão reprova; com divisão passa', () => {
    expect(rules(draft({ modality: 'pair', pairSplit: '' }))).toEqual(['FORMAT pairSplit']);
    expect(rules(draft({ modality: 'pair', pairSplit: 'alternate' }))).toEqual([]);
  });
  it('os parâmetros do formato e as faixas vêm do catálogo da API', () => {
    expect(rules(draft({ format: 'amrap', params: {} }))).toEqual(['FORMAT formatParams.minutes']);
    expect(rules(draft({ format: 'amrap', params: { minutes: '0' } }))).toEqual(['FORMAT formatParams.minutes']);
    expect(rules(draft({ format: 'amrap', params: { minutes: '91' } }))).toEqual(['FORMAT formatParams.minutes']);
    expect(rules(draft({ format: 'amrap', params: { minutes: '90' } }))).toEqual([]);
    expect(rules(draft({ format: 'intervals', params: { everyMin: '3', times: '1' } }))).toEqual(['FORMAT formatParams.times']);
    const otherRange = [{ code: 'amrap', labelPt: 'AMRAP', params: [{ name: 'minutes', min: 5, max: 10 }] }];
    expect(validateWodDraft(draft({ format: 'amrap', params: { minutes: '4' } }), otherRange).map((v) => v.path)).toEqual(['formatParams.minutes']);
    expect(validateWodDraft(draft({ format: 'amrap', params: { minutes: '4' } }), []).map((v) => v.path)).toEqual(['format']);
  });
});

describe('validateWodDraft: outros avisos', () => {
  it('título vazio, exercício não escolhido, movimento sem medida e número inválido', () => {
    expect(rules(draft({ title: '  ' }))).toEqual(['TITLE title']);
    expect(rules(draft({}, [move(1, { exerciseId: '' })]))).toEqual(['EXERCISE blocks.0.movements.0.exerciseId']);
    expect(rules(draft({}, [move(1, { reps: '' })]))).toEqual(['EMPTY blocks.0.movements.0']);
    expect(rules(draft({}, [move(1, { reps: '1000' })]))).toEqual(['RANGE blocks.0.movements.0.reps']);
    expect(rules(draft({}, [move(1, { reps: '1,5' })]))).toEqual(['RANGE blocks.0.movements.0.reps']);
    expect(rules(draft({ timeCapMin: '121' }))).toEqual(['RANGE timeCapSec']);
    expect(rules(draft({ timeCapMin: '20' }))).toEqual([]);
  });
});

describe('toRequest e fromWod', () => {
  it('manda só os parâmetros do formato, o tempo limite em segundos e nulo no que está vazio', () => {
    const body = toRequest(draft({ format: 'amrap', params: { minutes: '12', rounds: '5' }, timeCapMin: '20', notes: ' ', cohortId: '' }, [move(1, { reps: '', calories: '15', rxText: ' 60 kg ' })]), formats);
    expect(body).toMatchObject({
      format: 'amrap', formatParams: { minutes: 12, rounds: null, step: null, everyMin: null, times: null }, timeCapSec: 1200, notes: null, cohortId: null, pairSplit: null,
    });
    expect(body.blocks[0]!.movements[0]).toMatchObject({ reps: null, calories: 15, rxText: '60 kg', scaledExerciseId: null, scaledText: null });
  });
  it('dupla leva a divisão; as outras modalidades mandam nulo mesmo com divisão escolhida antes', () => {
    expect(toRequest(draft({ modality: 'pair', pairSplit: 'alternate' }), formats).pairSplit).toBe('alternate');
    expect(toRequest(draft({ modality: 'solo', pairSplit: 'alternate' }), formats).pairSplit).toBeNull();
  });
  it('ida e volta: o rascunho de um WOD da API gera o mesmo pedido', () => {
    const w = wod({ format: 'amrap', formatParams: { minutes: 12, rounds: null, step: null, everyMin: null, times: null }, timeCapSec: 1200, modality: 'pair', pairSplit: 'free', cohortId: ID(9), cohortName: 'Turma 9' });
    const d = fromWod(w as never);
    expect(d).toMatchObject({ format: 'amrap', params: { minutes: '12' }, timeCapMin: '20', modality: 'pair', pairSplit: 'free', cohortId: ID(9) });
    expect(toRequest(d, formats)).toMatchObject({ formatParams: { minutes: 12 }, timeCapSec: 1200, pairSplit: 'free', cohortId: ID(9) });
    expect(validateWodDraft(d, formats)).toEqual([]);
  });
});

describe('moveMovement e moveBlock', () => {
  const ids = (d: ReturnType<typeof draft>) => d.blocks.map((b) => b.movements.map((x) => x.exerciseId));
  it('subir e descer trocam o movimento de lugar só dentro do bloco', () => {
    const d = draft({}, [move(1), move(2), move(3)]);
    expect(ids(moveMovement(d, 0, 2, -1))).toEqual([[ID(1), ID(3), ID(2)]]);
    expect(ids(moveMovement(d, 0, 0, 1))).toEqual([[ID(2), ID(1), ID(3)]]);
    expect(moveMovement(d, 0, 0, -1)).toBe(d); // o primeiro não sobe
    expect(moveMovement(d, 0, 2, 1)).toBe(d); // o último não desce
    expect(moveMovement(d, 3, 0, 1)).toBe(d); // bloco que não existe
  });
  it('o bloco sobe e desce com os movimentos dele; o pedido sai na ordem nova', () => {
    const d = { ...draft(), blocks: [{ ...newBlock(), title: 'A', movements: [move(1)] }, { ...newBlock(), title: 'B', movements: [move(2), move(3)] }] };
    const down = moveBlock(d, 0, 1);
    expect(down.blocks.map((b) => b.title)).toEqual(['B', 'A']);
    expect(ids(down)).toEqual([[ID(2), ID(3)], [ID(1)]]);
    expect(toRequest(down, formats).blocks.map((b) => b.title)).toEqual(['B', 'A']);
    expect(moveBlock(d, 0, -1)).toBe(d);
    expect(moveBlock(d, 1, 1)).toBe(d);
  });
  it('withFreshKeys troca as chaves e mantém o conteúdo', () => {
    const d = draft({}, [move(1), move(2)]);
    const f = withFreshKeys(d);
    expect(toRequest(f, formats)).toEqual(toRequest(d, formats));
    expect(f.blocks[0]!.key).not.toBe(d.blocks[0]!.key);
    expect(f.blocks[0]!.movements.map((x) => x.key)).not.toEqual(d.blocks[0]!.movements.map((x) => x.key));
  });
});
