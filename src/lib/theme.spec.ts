import { describe, expect, it } from 'vitest';
import { accentCss, evaluateTheme, normalizeHex } from './theme';

// Vetores da HIST-ET-005 (mesma regra de comparação: ok e textColor exatos; razões com 3% de tolerância).
const V = [
  ['#000000', 'white', 21.0, 1.10, false], ['#FFFFFF', 'black', 21.0, 19.0, true], ['#1F6FEB', 'white', 4.63, 4.10, true],
  ['#E53935', 'black', 4.97, 4.49, true], ['#FFC107', 'black', 12.89, 11.66, true], ['#2E7D32', 'white', 5.13, 3.71, true],
  ['#1B5E20', 'white', 7.87, 2.41, false], ['#FFFF00', 'black', 19.56, 17.70, true], ['#800000', 'white', 10.95, 1.74, false],
  ['#808080', 'black', 5.32, 4.81, true], ['#595959', 'white', 7.00, 2.71, false], ['#8E24AA', 'white', 7.04, 2.70, false],
  ['#00BCD4', 'black', 9.14, 8.27, true], ['#3F51B5', 'white', 6.87, 2.77, false], ['#FF5722', 'black', 6.64, 6.01, true],
  ['#E91E63', 'black', 4.83, 4.37, true], ['#0D47A1', 'white', 8.63, 2.20, false], ['#00C853', 'black', 9.38, 8.49, true],
  ['#795548', 'white', 6.55, 2.90, false], ['#FF9800', 'black', 9.74, 8.82, true],
] as const;

describe('normalizeHex', () => {
  it('aceita #RRGGBB em qualquer caixa e devolve maiúsculas', () => {
    expect(normalizeHex('#1f6feb')).toBe('#1F6FEB');
    expect(normalizeHex('  #1F6FEB ')).toBe('#1F6FEB');
  });
  it('recusa o que não é #RRGGBB', () => {
    for (const bad of ['1F6FEB', '#FFF', '#1F6FEBA', '#GGGGGG', 'azul', '', null, undefined, '#1F6FE;}']) expect(normalizeHex(bad)).toBeNull();
  });
});

describe('contraste (mesma regra da API)', () => {
  it.each(V)('%s', (hex, textColor, textOnAccent, accentOnBackground, ok) => {
    const r = evaluateTheme(hex);
    expect(r.ok).toBe(ok);
    expect(r.textColor).toBe(textColor);
    expect(Math.abs(r.textOnAccent - textOnAccent) / textOnAccent).toBeLessThan(0.03);
    expect(Math.abs(r.accentOnBackground - accentOnBackground) / accentOnBackground).toBeLessThan(0.03);
  });
});

describe('accentCss (L-75)', () => {
  it('cor válida entra no :root com o texto certo', () => {
    expect(accentCss('#1F6FEB')).toBe(':root{--accent:#1F6FEB;--accent-fg:#FFFFFF}');
    expect(accentCss('#FFC107')).toBe(':root{--accent:#FFC107;--accent-fg:#000000}');
  });
  it('valor fora do formato nunca chega ao CSS: vale o padrão', () => {
    for (const bad of ['red', '#1f6feb', '#FFF', '#1F6FEB;}body{display:none', '</style><script>x</script>', '', null, undefined]) {
      expect(accentCss(bad)).toBe(':root{--accent:#6B7280;--accent-fg:#FFFFFF}');
    }
  });
});
