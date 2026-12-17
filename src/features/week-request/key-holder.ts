/**
 * Guarda a Idempotency-Key de uma ação que gasta dinheiro ou muda dado (pedir a semana).
 * A mesma chave vale enquanto os dados forem os mesmos: se a rede falhar, repetir a ação reenvia a mesma chave
 * e a API não cria um segundo pedido. Se a pessoa muda os dados, a chave é nova. `done()` solta a chave.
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

/** A resposta pode ter sido gravada e se perdido (rede, erro 5xx ou pedido ainda em andamento): a chave fica para o reenvio. */
export const keepsKey = (r: { status: number; code: string | null }): boolean => r.status === 0 || r.status >= 500 || r.code === 'IDEMPOTENCY_IN_PROGRESS';
