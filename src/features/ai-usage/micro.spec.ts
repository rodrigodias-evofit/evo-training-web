import { describe, expect, it } from 'vitest';
import { formatUsd, usageLevel, usagePercent } from './micro';

// O Intl põe um espaço sem quebra (U+00A0) entre o símbolo e o número.
const usd = (s: string) => s.replace(' ', '\u00a0');

describe('valores em micro-USD (HIST-ET-028)', () => {
  it('formata em dólar no padrão brasileiro', () => {
    expect(formatUsd(1_500_000)).toBe(usd('US$ 1,50'));
    expect(formatUsd(0)).toBe(usd('US$ 0,00'));
    expect(formatUsd(25_000_000)).toBe(usd('US$ 25,00'));
    expect(formatUsd(1)).toBe(usd('US$ 0,00'));
    expect(formatUsd(1_234_567_890)).toBe(usd('US$ 1.234,57'));
  });

  it('o aviso começa em 80%: 799.999 de 1.000.000 não avisa, 800.000 avisa', () => {
    expect(usageLevel(799_999, 0, 1_000_000)).toBe('ok');
    expect(usageLevel(800_000, 0, 1_000_000)).toBe('warn');
    expect(usageLevel(700_000, 100_000, 1_000_000)).toBe('warn'); // a reserva conta
    expect(usageLevel(999_999, 0, 1_000_000)).toBe('warn');
  });

  it('100% ou mais é limite atingido', () => {
    expect(usageLevel(1_000_000, 0, 1_000_000)).toBe('over');
    expect(usageLevel(900_000, 200_000, 1_000_000)).toBe('over');
  });

  it('limite 0 não divide por zero: o limite fica como não definido', () => {
    expect(usageLevel(500_000, 0, 0)).toBe('unset');
    expect(usagePercent(500_000, 0, 0)).toBeNull();
    expect(usageLevel(0, 0, -1)).toBe('unset');
  });

  it('a porcentagem arredonda para baixo e passa de 100 quando o gasto passa do limite', () => {
    expect(usagePercent(799_999, 0, 1_000_000)).toBe(79);
    expect(usagePercent(800_000, 0, 1_000_000)).toBe(80);
    expect(usagePercent(1_200_000, 0, 1_000_000)).toBe(120);
    expect(usagePercent(0, 0, 1_000_000)).toBe(0);
  });
});
