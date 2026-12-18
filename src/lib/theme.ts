export const DEFAULT_ACCENT = '#6B7280';
export const PAGE_BACKGROUND = '#101012';
const HEX = /^#[0-9A-F]{6}$/;

/** `#RRGGBB` em maiúsculas, ou null quando o texto não é uma cor nesse formato. Aceita `#rrggbb` e espaços nas pontas. */
export function normalizeHex(s: string | null | undefined): string | null {
  const t = (s ?? '').trim().toUpperCase();
  return HEX.test(t) ? t : null;
}

const lin = (c: number) => { const s = c / 255; return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; };
function luminance(hex: string): number {
  const n = parseInt(hex.slice(1), 16);
  return 0.2126 * lin((n >> 16) & 255) + 0.7152 * lin((n >> 8) & 255) + 0.0722 * lin(n & 255);
}
export const accentForeground = (accent: string) => evaluateTheme(accent).textColor === 'white' ? '#FFFFFF' : '#000000';
const ratio = (a: number, b: number) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);

/** Mesma regra WCAG da API: texto sobre a cor >= 4,5 e cor sobre o fundo escuro >= 3,0. A API decide; isto só antecipa o aviso. */
export function evaluateTheme(hex: string) {
  const l = luminance(hex);
  const white = ratio(1, l);
  const black = ratio(0, l);
  const textColor: 'white' | 'black' = white >= black ? 'white' : 'black';
  const textOnAccent = Math.max(white, black);
  const accentOnBackground = ratio(l, luminance(PAGE_BACKGROUND));
  return { textColor, textOnAccent, accentOnBackground, ok: textOnAccent >= 4.5 && accentOnBackground >= 3.0 };
}

/**
 * Texto de um elemento `<style nonce>` com a cor da equipe (L-75: a CSP bloqueia o atributo `style`).
 * O valor só entra depois de passar pelo formato `#RRGGBB`; senão vale o padrão neutro.
 */
export function accentCss(hex: string | null | undefined): string {
  const accent = hex && HEX.test(hex) ? hex : DEFAULT_ACCENT;
  const fg = accentForeground(accent);
  return `:root{--accent:${accent};--accent-fg:${fg}}`;
}

/**
 * Aplica a cor na página aberta, sem recarregar. Usa o CSSOM (`style.setProperty`), que a CSP permite;
 * o atributo `style` e uma troca do texto do <style nonce> (o nonce muda a cada requisição) ela bloqueia.
 * A próxima página carregada já traz a cor pelo <style nonce> do layout.
 */
export function applyAccent(hex: string | null | undefined): void {
  const accent = hex && HEX.test(hex) ? hex : DEFAULT_ACCENT;
  const root = document.documentElement.style;
  root.setProperty('--accent', accent);
  root.setProperty('--accent-fg', accentForeground(accent));
}
