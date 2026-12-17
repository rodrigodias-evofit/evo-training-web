/**
 * Guarda a `Idempotency-Key` de uma ação (publicar). A mesma chave vale enquanto o pedido for o mesmo: se a rede falhar, repetir a ação
 * reenvia a mesma chave e a API não publica duas vezes. Se o pedido muda, a chave é nova. Depois de uma resposta final, `done()` apaga a chave.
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
