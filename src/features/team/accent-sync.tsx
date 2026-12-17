'use client';
import { useEffect } from 'react';
import { DEFAULT_ACCENT, applyAccent, normalizeHex } from '@/lib/theme';

/**
 * Garante a cor da equipe quando a página chega por navegação interna (por exemplo, depois do login).
 * Nesse caso o servidor não manda `<style nonce>`: o nonce muda a cada requisição e a CSP da página aberta
 * bloquearia um elemento novo. Na carga completa o `<style nonce>` já aplicou a cor e este componente não faz nada.
 */
export function AccentSync({ hex }: { hex: string | null }) {
  useEffect(() => {
    const want = normalizeHex(hex) ?? DEFAULT_ACCENT;
    const have = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim().toUpperCase();
    if (have !== want.toUpperCase()) applyAccent(want);
  }, [hex]);
  return null;
}
