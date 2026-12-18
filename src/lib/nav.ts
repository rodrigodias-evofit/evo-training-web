import { messages } from '@/lib/messages.pt-BR';

export type Role = 'admin' | 'coach' | 'athlete';
export interface NavItem { href: string; label: string; roles: Role[] }

/** Cada história seguinte acrescenta um item no fim. */
export const navItems: NavItem[] = [
  { href: '/athletes', label: messages.nav.athletes, roles: ['admin', 'coach'] },
  { href: '/privacy/security', label: messages.nav.security, roles: ['admin', 'coach', 'athlete'] },
  { href: '/team', label: messages.nav.team, roles: ['admin'] },
  { href: '/audit', label: messages.nav.audit, roles: ['admin'] },
  { href: '/catalog', label: messages.nav.catalog, roles: ['admin', 'coach'] }, // catalog
  { href: '/pain-alerts', label: messages.painAlerts.navLabel, roles: ['coach'] }, // sessions (HIST-ET-018); a rota da API é só do treinador
  { href: '/cohorts', label: messages.cohorts.nav, roles: ['admin', 'coach'] }, // wods
  { href: '/wods', label: messages.wods.nav, roles: ['coach'] }, // wods
  { href: '/privacy/notice', label: messages.nav.privacyNotice, roles: ['admin', 'coach', 'athlete'] }, // aviso público (LGPD)
];

export const itemsFor = (roles: Record<Role, boolean>): NavItem[] => navItems.filter((i) => i.roles.some((r) => roles[r]));
