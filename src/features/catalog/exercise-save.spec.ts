import { beforeEach, describe, expect, it, vi } from 'vitest';

const POST = vi.hoisted(() => vi.fn());
const PATCH = vi.hoisted(() => vi.fn());
vi.mock('@/api/browser', () => ({ apiBrowser: { POST, PATCH } }));
import { createExercise, updateExercise, valuesOf } from './exercise-save';
import { detail as fixture } from './test-fixtures';
import type { ExerciseDetail } from './types';

const detail = (n: number, over: Partial<ExerciseDetail> = {}) => fixture(n, over) as ExerciseDetail;

beforeEach(() => {
  for (const f of [POST, PATCH]) f.mockReset().mockResolvedValue({ data: detail(1), response: new Response(null, { status: 200 }) });
});

describe('a consulta de vídeo vai igual à prévia', () => {
  it('ao criar: tira acento e símbolo e acrescenta "execucao"; sem texto, o campo não vai', async () => {
    const v = valuesOf(detail(1));
    await createExercise({ ...v, videoQuery: ' Supino c/ Halter à Mão ' });
    expect(POST.mock.calls[0]![1].body.videoQuery).toBe('supino c halter a mao execucao');
    await createExercise({ ...v, videoQuery: '  ' });
    expect(POST.mock.calls[1]![1].body).not.toHaveProperty('videoQuery');
  });
  it('ao editar: só vai o que mudou depois de corrigido', async () => {
    const current = detail(1, { videoQuery: 'back squat execucao' });
    const v = valuesOf(current);
    expect((await updateExercise(current, { ...v, videoQuery: 'Back Squat' })).result).toEqual({ kind: 'nothing' });
    expect(PATCH).not.toHaveBeenCalled();
    await updateExercise(current, { ...v, videoQuery: 'Agachamento' });
    expect(PATCH.mock.calls[0]![1].body).toEqual({ videoQuery: 'agachamento execucao' });
  });
});
