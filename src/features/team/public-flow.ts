import type { components } from '@/api/schema';

/** Tipos dos fluxos públicos (convite e redefinição). As ações de servidor ficam em src/app e chegam por propriedade. */
export type Roles = components['schemas']['Roles'];
export type InviteInfo = components['schemas']['InviteInspectResponse'];
export type DocRef = { docKind: 'terms' | 'privacy'; version: number };

export type InspectResult = { ok: true; info: InviteInfo } | { ok: false; reason: 'invalid' | 'limited' | 'error' };
export type AcceptInput = { token: string; name: string; password: string; acceptedDocs: DocRef[] };
/** Em sucesso a ação redireciona e não devolve nada. */
export type AcceptResult = { ok: false; reason: 'invalid' | 'weak' | 'email_in_use' | 'age' | 'validation' | 'limited' | 'error' };
export type ResetRequestResult = { ok: true } | { ok: false; reason: 'validation' | 'limited' | 'error' };
export type ResetConfirmResult = { ok: true } | { ok: false; reason: 'invalid' | 'weak' | 'limited' | 'error' };

export type InviteActions = {
  inspect: (token: string) => Promise<InspectResult>;
  accept: (input: AcceptInput) => Promise<AcceptResult | undefined>;
};
export type ResetActions = {
  request: (email: string) => Promise<ResetRequestResult>;
  confirm: (token: string, password: string) => Promise<ResetConfirmResult>;
};

/**
 * Tira o código do endereço antes de qualquer outra coisa: ele não fica no histórico, na barra de endereço
 * nem em `Referer`. O servidor entrega o código no fragmento (`/invite#<código>`, `/reset#<código>`), que não chega
 * ao servidor. Se ele ainda vier no caminho (`/invite/<código>`) ou em `?token=`, também é lido e apagado.
 * O código fica só na memória desta aba. Não é gravado em cookie, storage nem log.
 */
export function takeFromAddress(kind: 'invite' | 'reset'): string | null {
  const { pathname, search, hash } = window.location;
  const decode = (s: string) => { try { return decodeURIComponent(s); } catch { return null; } };
  let token: string | null = hash.length > 1 ? decode(hash.slice(1)) : null;
  if (!token && kind === 'invite') {
    const m = /^\/invite\/([^/]+)\/?$/.exec(pathname);
    if (m) token = decode(m[1]!);
  }
  if (!token && kind === 'reset') token = new URLSearchParams(search).get('token');
  if (pathname !== `/${kind}` || search !== '' || hash !== '') window.history.replaceState(null, '', `/${kind}`);
  token = token?.trim().replace(/[.,;]+$/, '') || null; // alguns programas de e-mail põem no link o ponto final da frase
  return token && token.length <= 200 ? token : null;
}
