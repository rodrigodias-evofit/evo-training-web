import { describe, expect, it } from 'vitest';
import { buildChart, diffAgainst, formatDay, formatDelta, formatValue, seriesFor, summarize, type MeasurementDto } from './series';

// Vetor fixo da HIST-ET-025 (o mesmo do aplicativo, em chart.spec.ts).
const row = (id: string, measuredOn: string, createdAt: string, over: Partial<MeasurementDto>): MeasurementDto => ({
  id, measuredOn, weightKg: 0, waistCm: null, hipCm: null, chestCm: null, armCm: null, thighCm: null, rev: 1, createdAt, ...over,
});
const ID = (n: number) => `0190a000-0000-7000-8000-00000250${String(n).padStart(4, '0')}`;
const VECTOR: MeasurementDto[] = [
  row(ID(4), '2027-01-15', '2027-01-15T10:00:00.000Z', { weightKg: 78.1, waistCm: 81.0, thighCm: 55.0 }),
  row(ID(2), '2027-01-01', '2027-01-01T11:00:00.000Z', { weightKg: 79.6 }),
  row(ID(3), '2027-01-08', '2027-01-08T10:00:00.000Z', { weightKg: 78.9, waistCm: 82.0 }),
  row(ID(1), '2027-01-01', '2027-01-01T10:00:00.000Z', { weightKg: 80.0 }),
];

describe('seriesFor', () => {
  it('peso: por data vale a linha mais recente; ordem crescente de data', () => {
    expect(seriesFor(VECTOR, 'weightKg')).toEqual([
      { date: '2027-01-01', value: 79.6 }, { date: '2027-01-08', value: 78.9 }, { date: '2027-01-15', value: 78.1 },
    ]);
  });

  it('a ordem de chegada não muda o resultado', () => {
    expect(seriesFor([...VECTOR].reverse(), 'weightKg').map((p) => p.value)).toEqual([79.6, 78.9, 78.1]);
  });

  it('mesma hora de criação: desempata pelo id', () => {
    const same = [row(ID(9), '2027-01-01', '2027-01-01T10:00:00.000Z', { weightKg: 70 }), row(ID(8), '2027-01-01', '2027-01-01T10:00:00.000Z', { weightKg: 71 })];
    expect(seriesFor(same, 'weightKg')).toEqual([{ date: '2027-01-01', value: 70 }]);
  });

  it('a linha mais recente sem valor na medida não apaga o valor da anterior do mesmo dia', () => {
    const items = [row(ID(1), '2027-01-08', '2027-01-08T09:00:00.000Z', { weightKg: 79, waistCm: 83 }), row(ID(2), '2027-01-08', '2027-01-08T10:00:00.000Z', { weightKg: 78.5 })];
    expect(seriesFor(items, 'waistCm')).toEqual([{ date: '2027-01-08', value: 83 }]);
  });

  it('cintura: 2 pontos; coxa: 1 ponto; lista vazia: nenhum ponto', () => {
    expect(seriesFor(VECTOR, 'waistCm')).toEqual([{ date: '2027-01-08', value: 82 }, { date: '2027-01-15', value: 81 }]);
    expect(seriesFor(VECTOR, 'thighCm')).toEqual([{ date: '2027-01-15', value: 55 }]);
    expect(seriesFor([], 'weightKg')).toEqual([]);
  });
});

describe('summarize e diffAgainst (RF-9.2, L-52)', () => {
  it('peso: -1,5 desde o primeiro registro e -0,8 desde o último', () => {
    const s = summarize(seriesFor(VECTOR, 'weightKg'))!;
    expect(s.first).toEqual({ date: '2027-01-01', value: 79.6 });
    expect(s.previous).toEqual({ date: '2027-01-08', value: 78.9 });
    expect(s.last).toEqual({ date: '2027-01-15', value: 78.1 });
    expect(s.deltaFromFirst).toBe(-1.5);
    expect(s.deltaFromPrevious).toBe(-0.8);
  });

  it('cintura: 2 pontos, -1,0 desde o primeiro', () => {
    const s = summarize(seriesFor(VECTOR, 'waistCm'))!;
    expect(s.deltaFromFirst).toBe(-1);
    expect(s.deltaFromPrevious).toBe(-1);
  });

  it('menos de 2 pontos: null', () => {
    expect(summarize(seriesFor(VECTOR, 'thighCm'))).toBeNull();
    expect(summarize([])).toBeNull();
  });

  it('valor digitado 77,5: -2,1 contra o primeiro e -0,6 contra o último; lista vazia: null', () => {
    expect(diffAgainst(seriesFor(VECTOR, 'weightKg'), 77.5)).toEqual({ fromFirst: -2.1, fromLast: -0.6 });
    expect(diffAgainst([], 77.5)).toBeNull();
  });
});

describe('buildChart', () => {
  const chart = buildChart(seriesFor(VECTOR, 'weightKg'));

  it('x proporcional à data: 24, 160 e 296', () => {
    expect(chart.dots.map((d) => d.x)).toEqual([24, 160, 296]);
  });

  it('todos os y entre 24 e 136; valor menor fica mais baixo (y maior)', () => {
    for (const d of chart.dots) { expect(d.y).toBeGreaterThanOrEqual(24); expect(d.y).toBeLessThanOrEqual(136); }
    const [y796, y789, y781] = chart.dots.map((d) => d.y);
    expect(y781!).toBeGreaterThan(y796!);
    expect(y789!).toBeGreaterThan(y796!);
    expect(y781!).toBeGreaterThan(y789!);
  });

  it('caminho começa em M, segue em L, e cada ponto tem rótulo com data e valor', () => {
    expect(chart.path).toMatch(/^M 24 [\d.]+ L 160 [\d.]+ L 296 [\d.]+$/);
    expect(chart.dots.map((d) => d.label)).toEqual(['01/01/2027: 79,6', '08/01/2027: 78,9', '15/01/2027: 78,1']);
  });

  it('amplitude zero centraliza a linha; lista vazia não desenha nada', () => {
    const flat = buildChart([{ date: '2027-01-01', value: 80 }, { date: '2027-01-08', value: 80 }]);
    expect(flat.dots.map((d) => d.y)).toEqual([80, 80]);
    expect(buildChart([])).toEqual({ path: '', dots: [] });
  });
});

describe('formato na tela', () => {
  it('vírgula decimal, sinal na diferença e data DD/MM/AAAA', () => {
    expect(formatValue(78.1)).toBe('78,1');
    expect(formatValue(80)).toBe('80,0');
    expect(formatDelta(1.2)).toBe('+1,2');
    expect(formatDelta(-0.4)).toBe('-0,4');
    expect(formatDelta(-0.04)).toBe('0,0');
    expect(formatDay('2027-01-15')).toBe('15/01/2027');
  });
});
