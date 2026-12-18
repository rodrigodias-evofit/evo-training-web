import { render, screen } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import type { ReactElement, ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { server } from '@/test/msw';

const hdrs = vi.hoisted(() => ({ path: '/wods' }));
vi.mock('next/headers', () => ({
  cookies: async () => ({ get: () => ({ value: 'tok' }), set: vi.fn(), delete: vi.fn() }),
  headers: async () => new Headers({ 'x-evo-path': hdrs.path }),
}));

import CohortsLayout from './cohorts/layout';
import PainAlertsLayout from './pain-alerts/layout';
import WodsLayout from './wods/layout';

const API = 'http://api.test';
type Roles = Partial<Record<'admin' | 'coach' | 'athlete', boolean>>;
const asUser = (r: Roles) => {
  const roles = { admin: false, coach: false, athlete: false, ...r };
  server.use(http.get(`${API}/v1/me`, () => HttpResponse.json({ user: { id: '0190a000-0000-7000-8000-0000000000a1', name: 'A', email: 'a@exemplo.test', roles }, roles, team: { name: 'Equipe Exemplo', accentHex: null }, termsPending: [] })));
};
const FORBIDDEN = 'Você não tem acesso a esta tela.';
const show = async (layout: (p: { children: ReactNode }) => unknown) => render((await layout({ children: <p>conteúdo da área</p> })) as ReactElement);
const WOD = '0190a000-0000-7000-8000-b0d000000001';

beforeEach(() => { vi.stubEnv('API_BASE_URL', API); hdrs.path = '/wods'; });

describe('papel conferido no servidor (auditoria final, x-roles do contrato)', () => {
  it('usuário só aluno vê StateForbidden em /wods, /wods/new, /wods/<id>, /cohorts e /pain-alerts', async () => {
    asUser({ athlete: true });
    for (const path of ['/wods', '/wods/new', `/wods/${WOD}`]) {
      hdrs.path = path;
      const r = await show(WodsLayout);
      expect(screen.getByRole('alert'), path).toHaveTextContent(FORBIDDEN);
      expect(screen.queryByText('conteúdo da área')).toBeNull();
      r.unmount();
    }
    for (const layout of [CohortsLayout, PainAlertsLayout]) {
      const r = await show(layout);
      expect(screen.getByRole('alert')).toHaveTextContent(FORBIDDEN);
      expect(screen.queryByText('conteúdo da área')).toBeNull();
      r.unmount();
    }
  });
  it('treinador entra em WOD, turmas e alertas de dor', async () => {
    asUser({ coach: true });
    for (const layout of [WodsLayout, CohortsLayout, PainAlertsLayout]) {
      const r = await show(layout);
      expect(screen.getByText('conteúdo da área')).toBeInTheDocument();
      r.unmount();
    }
  });
  it('administrador sem papel de treinador lê turmas, mas não entra em WOD nem em alertas de dor', async () => {
    asUser({ admin: true });
    const a = await show(CohortsLayout);
    expect(screen.getByText('conteúdo da área')).toBeInTheDocument();
    a.unmount();
    for (const layout of [WodsLayout, PainAlertsLayout]) {
      const r = await show(layout);
      expect(screen.getByRole('alert')).toHaveTextContent(FORBIDDEN);
      r.unmount();
    }
  });
  it('o quadro do WOD abre para o aluno (GET /v1/wods/{wodId}/board aceita aluno)', async () => {
    asUser({ athlete: true });
    hdrs.path = `/wods/${WOD}/board`;
    await show(WodsLayout);
    expect(screen.getByText('conteúdo da área')).toBeInTheDocument();
  });
  it('API fora do ar fecha a área', async () => {
    server.use(http.get(`${API}/v1/me`, () => HttpResponse.error()));
    await show(PainAlertsLayout);
    expect(screen.getByRole('alert')).toHaveTextContent(FORBIDDEN);
  });
});
