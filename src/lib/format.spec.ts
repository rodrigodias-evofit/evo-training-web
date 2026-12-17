import { formatDate, formatDecimal, formatTime } from './format';

describe('format (RNF-7)', () => {
  it('data em DD/MM/AAAA no fuso de Brasília', () => {
    expect(formatDate('2026-12-18T02:00:00Z')).toBe('17/12/2026');
  });
  it('decimal com vírgula', () => {
    expect(formatDecimal(72.5)).toBe('72,5');
  });
  it('hora em 24 h no fuso de Brasília', () => {
    expect(formatTime('2026-12-17T21:30:00Z')).toBe('18:30');
    expect(formatTime('2026-12-17T03:05:00Z')).toBe('00:05');
  });
});
