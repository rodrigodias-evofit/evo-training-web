import { leaveSession } from '@/features/auth';
import { messages } from '@/lib/messages.pt-BR';

export type CallResult<T> =
  | { ok: true; status: number; data: T }
  | { ok: false; status: number; code: string | null; offline: boolean };

const errorCode = (body: unknown): string | null => {
  const c = (body as { error?: { code?: unknown } } | undefined)?.error?.code;
  return typeof c === 'string' ? c : null;
};
const offlineNow = () => typeof navigator !== 'undefined' && navigator.onLine === false;

type Raw<T> = { data?: T; error?: unknown; response: Response };

/** Executa uma chamada do cliente da API e separa sucesso, erro do contrato e falha de rede. A sessão inválida volta ao login. */
export async function attempt<T>(call: () => Promise<Raw<T>>, empty?: T): Promise<CallResult<T>> {
  try {
    const r = await call();
    if (r.response.status === 401) {
      leaveSession(r.error);
      return { ok: false, status: 401, code: errorCode(r.error), offline: false };
    }
    if (r.response.ok) return { ok: true, status: r.response.status, data: (r.data ?? empty) as T };
    return { ok: false, status: r.response.status, code: errorCode(r.error), offline: false };
  } catch {
    return { ok: false, status: 0, code: null, offline: offlineNow() };
  }
}

const KNOWN = messages.errors as Record<string, string>;

/** Mensagem em português para um erro do contrato ou de rede. */
export function errorText(r: { status: number; code: string | null; offline: boolean }): string {
  if (r.offline) return messages.errors.offline;
  if (r.status === 429) return messages.errors.limited;
  return (r.code && KNOWN[r.code]) || messages.errors.generic;
}
