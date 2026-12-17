import { describe, expect, it } from 'vitest';
import { EMPTY_FILTERS, parseFilters, toQuery } from './filters';

describe('filtros do catálogo no endereço', () => {
  it('lê só valores conhecidos e descarta o resto', () => {
    expect(parseFilters({ q: ' agach ', pattern: 'squat', kind: 'cardio', equipment: 'barbell', archived: '1' }))
      .toEqual({ q: 'agach', pattern: 'squat', kind: 'cardio', equipment: 'barbell', archived: true });
    expect(parseFilters({ pattern: 'DROP TABLE', kind: 'x', equipment: ['a b'], archived: 'true' })).toEqual(EMPTY_FILTERS);
  });
  it('monta o texto de consulta sem campos vazios e com os extras', () => {
    expect(toQuery(EMPTY_FILTERS)).toBe('');
    expect(toQuery({ ...EMPTY_FILTERS, q: 'a b', kind: 'cardio' })).toBe('?q=a+b&kind=cardio');
    expect(toQuery(EMPTY_FILTERS, { copy: 'x' })).toBe('?copy=x');
  });
  it('ida e volta mantém os filtros', () => {
    const f = { q: 'remada', pattern: 'pull_h', kind: 'strength' as const, equipment: 'dumbbell', archived: true };
    expect(parseFilters(Object.fromEntries(new URLSearchParams(toQuery(f))))).toEqual(f);
  });
});
