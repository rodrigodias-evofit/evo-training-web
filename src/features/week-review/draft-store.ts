import type { Draft } from './types';

/** Cópia do rascunho no aparelho (só nesta aba). Serve para a pessoa não perder o que digitou se a sessão acabar ou a página recarregar. */
export interface Stored { revision: number; draft: Draft }
const keyOf = (versionId: string) => `evo.week-review.draft.${versionId}`;

export function saveStored(versionId: string, value: Stored): void {
  try { sessionStorage.setItem(keyOf(versionId), JSON.stringify(value)); } catch { /* sem espaço ou bloqueado: o rascunho segue na tela */ }
}
export function readStored(versionId: string): Stored | null {
  try {
    const raw = sessionStorage.getItem(keyOf(versionId));
    const v = raw ? (JSON.parse(raw) as Stored) : null;
    return v && typeof v.revision === 'number' && Array.isArray(v.draft) ? v : null;
  } catch { return null; }
}
export function clearStored(versionId: string): void {
  try { sessionStorage.removeItem(keyOf(versionId)); } catch { /* nada a limpar */ }
}

/** Guarda a Idempotency-Key de uma ação: a mesma chave vale enquanto os dados forem os mesmos, então repetir depois de uma queda de rede não grava duas vezes. */
export function createKeyHolder(newKey: () => string = () => crypto.randomUUID()) {
  let fp: string | null = null;
  let key: string | null = null;
  return {
    keyFor(data: unknown): string {
      const now = JSON.stringify(data);
      if (key === null || now !== fp) { key = newKey(); fp = now; }
      return key;
    },
    done() { key = null; fp = null; },
  };
}
