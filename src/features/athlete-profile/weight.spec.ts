import { describe, expect, it } from 'vitest';
import { kgText, parseKg } from './weight';

describe('peso: vírgula ou ponto e até duas casas', () => {
  it.each([['82,5', 82.5], ['82.5', 82.5], ['100', 100], ['0,01', 0.01], ['80,55', 80.55], [' 90 ', 90], ['999,99', 999.99]])('aceita %s', (text, value) => {
    expect(parseKg(text)).toBe(value);
  });
  it.each(['', 'abc', '80,555', '80.555', '1.000,50', '-5', '8,', ',5', '80 kg', '1e3', '80,5,5'])('recusa %s', (text) => {
    expect(parseKg(text)).toBeNull();
  });
  it('os limites (maior que 0 e até 999) não são checados aqui: vêm da API', () => {
    expect(parseKg('0')).toBe(0);
    expect(parseKg('1000')).toBe(1000);
  });
  it('mostra com vírgula e sem casas inúteis', () => {
    expect(kgText(82.5)).toBe('82,5');
    expect(kgText(100)).toBe('100');
    expect(kgText(80.55)).toBe('80,55');
  });
});
