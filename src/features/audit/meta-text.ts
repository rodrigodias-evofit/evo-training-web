import { messages } from '@/lib/messages.pt-BR';

const m = messages.audit.meta;
type Meta = Record<string, unknown>;
export interface MetaContext { userName: (id: string | null) => string }

const bool = (v: unknown) => (typeof v === 'boolean' ? (v ? m.yes : m.no) : null);
const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? String(v) : null);
const pick = (map: Record<string, string>, v: unknown) => (typeof v === 'string' && Object.hasOwn(map, v) ? map[v]! : null);
const pair = (label: string, v: string | null) => (v === null ? null : `${label}: ${v}`);
const ROLE_KEYS = [['isAdmin', 'admin'], ['isCoach', 'coach'], ['isAthlete', 'athlete']] as const; // nomes que a API grava na auditoria
const rolesOf = (v: unknown): string | null => {
  if (typeof v !== 'object' || v === null) return null;
  const r = v as Record<string, unknown>;
  const names = ROLE_KEYS.filter(([k]) => r[k] === true).map(([, label]) => m[label]);
  return names.length ? names.join(', ') : null;
};
const list = (v: unknown, map: Record<string, string>): string | null => {
  if (!Array.isArray(v)) return null;
  const names = v.map((x) => pick(map, x)).filter((x): x is string => x !== null);
  return names.length ? names.join(', ') : null;
};
const id = (v: unknown) => (typeof v === 'string' ? v : null);

/** Cada ação mostra só os pares da sua lista fechada, em texto curto. Chave fora da lista nunca aparece. */
const pairs: Record<string, (x: Meta, c: MetaContext) => (string | null)[]> = {
  'auth.login': (x) => [pair(m.client, pick(m.clientValue, x.client))],
  'auth.login_failed': (x) => [pair(m.client, pick(m.clientValue, x.client)), pair(m.locked, bool(x.locked))],
  'auth.password_reset': (x) => [pair(m.phase, pick(m.phaseValue, x.phase))],
  'user.role_change': (x) => [
    x.prevIsAdmin !== x.isAdmin ? ((a, b) => (a && b ? m.change(m.admin, a, b) : null))(bool(x.prevIsAdmin), bool(x.isAdmin)) : null,
    x.prevIsCoach !== x.isCoach ? ((a, b) => (a && b ? m.change(m.coach, a, b) : null))(bool(x.prevIsCoach), bool(x.isCoach)) : null,
  ],
  'user.disable': (x) => [pair(m.newState, pick(m.stateValue, x.to))],
  'link.change': (x, c) => [x.toCoachId === undefined ? null : m.fromTo(x.fromCoachId === null ? messages.audit.noCoach : c.userName(id(x.fromCoachId)), c.userName(id(x.toCoachId)))],
  'invite.create': (x) => [pair(m.roles, rolesOf(x.roles)), x.resend === true ? m.resend : null, x.adultConfirmed === true ? m.adultConfirmed : null],
  'invite.accept': (x) => [pair(m.roles, rolesOf(x.roles))],
  'week.approve': (x) => [pair(m.version, num(x.versionNo))],
  'week.change_decision': (x) => [pair(m.decision, pick(m.decisionValue, x.decision)), pair(m.count, num(x.count))],
  'consent.grant': (x) => [pair(m.kind, pick(m.consentKind, x.kind)), pair(m.textVersion, num(x.textVersion))],
  'consent.decline': (x) => [pair(m.kind, pick(m.consentKind, x.kind)), pair(m.textVersion, num(x.textVersion))],
  'consent.revoke': (x) => [pair(m.kind, pick(m.consentKind, x.kind)), pair(m.textVersion, num(x.textVersion)), pair(m.eraseData, bool(x.eraseData))],
  'access.health_read': (x) => [pair(m.consents, list(x.consents, m.consentKind))],
  'access.photo_view': (x) => [pair(m.purpose, pick(m.purposeValue, x.purpose))],
  'flag.change': (x) => [pair(m.flag, pick(m.flagValue, x.key)), x.enabled === true ? m.on : x.enabled === false ? m.off : null],
  'authz.denied': (x) => [typeof x.method === 'string' && typeof x.route === 'string' && /^[A-Z]{3,7}$/.test(x.method) && /^[\w/:.{}-]{1,120}$/.test(x.route) ? `${m.route}: ${x.method} ${x.route}` : null],
  'ai.call': (x) => [pair(m.aiKind, pick(m.aiKindValue, x.kind)), typeof x.status === 'string' && /^[a-z_-]{1,20}$/i.test(x.status) ? `${m.status}: ${x.status}` : null],
  'team.update': (x) => [pair(m.fields, list(x.fields, m.fieldValue))],
};

/** Texto curto do `meta`. Vazio quando a ação não tem par para mostrar; o `meta` cru nunca aparece. */
export function metaText(action: string, meta: unknown, ctx: MetaContext): string {
  const build = Object.hasOwn(pairs, action) ? pairs[action] : undefined;
  if (!build || typeof meta !== 'object' || meta === null || Array.isArray(meta)) return '';
  return build(meta as Meta, ctx).filter((p): p is string => p !== null).join('; ');
}
