/** Primeiro objeto de `error.details` (lista com um objeto, descrito em `x-details-item`). */
export function firstDetail(error: unknown): Record<string, unknown> | null {
  const list = (error as { error?: { details?: unknown } } | undefined)?.error?.details;
  const first = Array.isArray(list) ? (list[0] as unknown) : null;
  return first && typeof first === 'object' ? (first as Record<string, unknown>) : null;
}

type Raw<T> = { data?: T; error?: unknown; response: Response };

/** Guarda o corpo do erro da última chamada, para ler `details`, que `attempt` não devolve. */
export function withErrorBody<T>(call: () => Promise<Raw<T>>) {
  const box: { error: unknown } = { error: undefined };
  return { box, call: async () => { const r = await call(); box.error = r.error; return r; } };
}

/** Resposta 403 `CONSENT_REQUIRED` vira dado (sem lesão, sem estado) em vez de erro, para a tela apagar o que mostrava. */
export type Guarded<T> = { consentRequired: true } | { consentRequired: false; value: T };
export async function guarded<T>(call: () => Promise<Raw<T>>): Promise<Raw<Guarded<T>>> {
  const r = await call();
  const code = (r.error as { error?: { code?: unknown } } | undefined)?.error?.code;
  if (r.response.status === 403 && code === 'CONSENT_REQUIRED') return { data: { consentRequired: true }, response: new Response(null, { status: 200 }) };
  return { data: r.data === undefined ? undefined : { consentRequired: false, value: r.data }, error: r.error, response: r.response };
}
