/**
 * Guarda a Idempotency-Key de uma ação (criar ou reenviar convite).
 * A mesma chave vale enquanto os dados forem os mesmos: se a rede falhar, repetir a ação reenvia a mesma chave
 * e a API não cria um segundo convite. Se a pessoa muda os dados, a chave é nova. Depois de uma resposta final
 * (sucesso), a próxima ação começa com chave nova.
 */
export function createKeyHolder(newKey: () => string = () => crypto.randomUUID()) {
  let fingerprint: string | null = null;
  let key: string | null = null;
  return {
    keyFor(data: unknown): string {
      const fp = JSON.stringify(data);
      if (key === null || fp !== fingerprint) {
        key = newKey();
        fingerprint = fp;
      }
      return key;
    },
    done() { key = null; fingerprint = null; },
  };
}
export type KeyHolder = ReturnType<typeof createKeyHolder>;
