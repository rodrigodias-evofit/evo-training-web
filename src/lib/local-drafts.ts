/** Rascunhos guardados nesta aba têm a chave `evo.<tela>.draft.<id>`. Ao sair da conta, todos saem do aparelho. */
export function clearLocalDrafts(): void {
  try {
    for (const key of Object.keys(sessionStorage)) if (/^evo\..+\.draft\./.test(key)) sessionStorage.removeItem(key);
  } catch { /* armazenamento bloqueado: não há rascunho guardado */ }
}
