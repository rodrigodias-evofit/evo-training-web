import type { WodDraft } from './wod-draft';

/**
 * Cópia do rascunho do WOD neste aparelho (só nesta aba), com a chave `evo.wod.draft.<id>` (`new` para o WOD ainda não gravado).
 * Serve para a pessoa não perder o que digitou se a sessão acabar. Ao sair da conta, `clearLocalDrafts` apaga a cópia (L-108).
 */
export interface StoredWod { draft: WodDraft }
export const localDraftKey = (wodId: string | null) => `evo.wod.draft.${wodId ?? 'new'}`;

export function saveLocalDraft(wodId: string | null, draft: WodDraft): void {
  try { sessionStorage.setItem(localDraftKey(wodId), JSON.stringify({ draft })); } catch { /* sem espaço ou bloqueado: o rascunho segue na tela */ }
}
export function readLocalDraft(wodId: string | null): StoredWod | null {
  try {
    const raw = sessionStorage.getItem(localDraftKey(wodId));
    const v = raw ? (JSON.parse(raw) as StoredWod) : null;
    return v && v.draft && Array.isArray(v.draft.blocks) ? v : null;
  } catch { return null; }
}
export function clearLocalDraft(wodId: string | null): void {
  try { sessionStorage.removeItem(localDraftKey(wodId)); } catch { /* nada a limpar */ }
}
