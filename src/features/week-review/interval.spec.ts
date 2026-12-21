import { expect, it } from 'vitest';
import { fromVersion, toBody } from './draft';
import { parseForm, toForm } from './item-form';
import { item, version } from './test-fixtures';

it('separa duração e descanso no rascunho, permite trocar e remover a sugestão', () => {
  const draft = fromVersion(version({}, [item(1, { durationSec: 20, restSec: 75 })]));
  const exercise = draft[0]!.blocks[0]!.items[0]!;
  const form = toForm(exercise);
  expect(form.restSec).toBe('75');
  for (const restSec of ['0', '-1', '1.5', '3601']) expect(parseForm({ ...form, restSec }).errors.restSec).toBeTruthy();
  for (const restSec of ['90', '']) {
    const result = parseForm({ ...form, restSec });
    expect(result.errors).toEqual({});
    Object.assign(exercise, result.patch);
    expect(toBody(draft).days[0]!.blocks[0]!.items[0]).toMatchObject({ durationSec: 20, restSec: restSec ? 90 : null });
  }
});
