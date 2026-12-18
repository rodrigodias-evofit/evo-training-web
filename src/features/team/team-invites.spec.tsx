import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { nav } from '@/features/auth';
import { server } from '@/test/msw';

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }) }));

import { TeamInvites } from './team-invites';

const B = 'http://localhost:3000/bff';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const ID = (n: number) => `0190a000-0000-7000-8000-0000000000${String(n).padStart(2, '0')}`;
const apiError = (code: string, status: number) => HttpResponse.json({ error: { code, message: 'x', details: [], requestId: 'r', retryAfterSec: null } }, { status });
const invite = (n: number, over: Record<string, unknown> = {}) => ({
  id: ID(n), email: `c${n}@exemplo.test`, roles: { admin: false, coach: true, athlete: false }, coachId: null, state: 'open',
  createdAt: '2026-12-17T12:00:00.000Z', expiresAt: '2026-12-20T12:00:00.000Z', usedAt: null, revokedAt: null, ...over,
});
const coach = { id: ID(40), name: 'Treinadora Exemplo', email: 't@exemplo.test', roles: { admin: false, coach: true, athlete: false }, status: 'active', lastLoginAt: null };
const list = (items: unknown[]) => HttpResponse.json({ items, nextCursor: null });

beforeEach(() => { vi.spyOn(nav, 'goTo').mockImplementation(() => {}); });

function serve(items: unknown[] = []) {
  server.use(
    http.get(`${B}/team/invites`, () => list(items)),
    http.get(`${B}/team/users`, () => list([coach])),
  );
}
const fillEmail = async (email: string) => fireEvent.change(await screen.findByLabelText('E-mail da pessoa'), { target: { value: email } });
const ADULT = 'Confirmo que este aluno tem 18 anos ou mais.';
const send = () => fireEvent.click(screen.getByRole('button', { name: 'Enviar convite' }));

describe('convites: Idempotency-Key', () => {
  it('toda criação manda Idempotency-Key em UUID; erro de rede e nova tentativa repetem a mesma chave', async () => {
    serve();
    const keys: (string | null)[] = [];
    let n = 0;
    server.use(http.post(`${B}/team/invites`, ({ request }) => {
      keys.push(request.headers.get('idempotency-key'));
      return n++ === 0 ? HttpResponse.error() : HttpResponse.json(invite(1), { status: 201 });
    }));
    render(<TeamInvites />);
    await fillEmail('Nova@Exemplo.test');
    send();
    expect(await screen.findByText('Não foi possível concluir. Tente de novo.')).toBeInTheDocument();
    send();
    expect(await screen.findByText('Convite enviado.')).toBeInTheDocument();
    expect(keys).toHaveLength(2);
    expect(keys[0]).toMatch(UUID);
    expect(keys[1]).toBe(keys[0]);
  });
  it('mudar os dados depois da falha usa uma chave nova; depois do sucesso, também', async () => {
    serve();
    const sent: { key: string | null; email: string }[] = [];
    let n = 0;
    server.use(http.post(`${B}/team/invites`, async ({ request }) => {
      sent.push({ key: request.headers.get('idempotency-key'), email: ((await request.json()) as { email: string }).email });
      return n++ === 0 ? HttpResponse.error() : HttpResponse.json(invite(1), { status: 201 });
    }));
    render(<TeamInvites />);
    await fillEmail('a@exemplo.test');
    send();
    await screen.findByText('Não foi possível concluir. Tente de novo.');
    await fillEmail('b@exemplo.test');
    send();
    await screen.findByText('Convite enviado.');
    await fillEmail('b@exemplo.test');
    send();
    await waitFor(() => expect(sent).toHaveLength(3));
    expect(sent[1]!.key).not.toBe(sent[0]!.key);
    expect(sent[2]!.key).not.toBe(sent[1]!.key); // depois do sucesso, mesmo com os mesmos dados
    expect(sent.map((s) => s.email)).toEqual(['a@exemplo.test', 'b@exemplo.test', 'b@exemplo.test']); // e-mail em minúsculas
  });
  it('reenviar manda Idempotency-Key; falha de rede repete a mesma chave', async () => {
    serve([invite(2)]);
    const keys: (string | null)[] = [];
    let n = 0;
    server.use(http.post(`${B}/team/invites/${ID(2)}/resend`, ({ request }) => {
      keys.push(request.headers.get('idempotency-key'));
      return n++ === 0 ? HttpResponse.error() : HttpResponse.json(invite(3));
    }));
    render(<TeamInvites />);
    const btn = await screen.findByRole('button', { name: 'Reenviar o convite de c2@exemplo.test' });
    fireEvent.click(btn);
    await screen.findByRole('alert');
    fireEvent.click(screen.getByRole('button', { name: 'Reenviar o convite de c2@exemplo.test' }));
    expect(await screen.findByText('Convite reenviado.')).toBeInTheDocument();
    expect(keys[0]).toMatch(UUID);
    expect(keys[1]).toBe(keys[0]);
  });
});

describe('convites: regras da tela', () => {
  it('a lista não mostra código de convite, nem escondido', async () => {
    serve([invite(4, { token: 'segredo-que-nao-deveria-vir' }), invite(5, { state: 'used', usedAt: '2026-12-17T13:00:00.000Z' })]);
    const { container } = render(<TeamInvites />);
    await screen.findByText('c4@exemplo.test');
    expect(container.innerHTML).not.toContain('segredo');
    expect(container.innerHTML).not.toMatch(/\d{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\./); // formato <equipe>.<segredo>
    expect(within(screen.getByRole('table')).getByText('Usado')).toBeInTheDocument();
  });
  it('convite usado não tem "Reenviar" nem "Revogar"; aberto tem os dois', async () => {
    serve([invite(6), invite(7, { state: 'used', usedAt: '2026-12-17T13:00:00.000Z' })]);
    render(<TeamInvites />);
    await screen.findByText('c6@exemplo.test');
    expect(screen.getByRole('button', { name: 'Revogar o convite de c6@exemplo.test' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /c7@exemplo.test/ })).toBeNull();
  });
  it('papel de aluno limpa os outros e mostra o seletor de treinador; envia coachId', async () => {
    serve();
    let sent: unknown;
    server.use(http.post(`${B}/team/invites`, async ({ request }) => { sent = await request.json(); return HttpResponse.json(invite(8, { roles: { admin: false, coach: false, athlete: true } }), { status: 201 }); }));
    render(<TeamInvites />);
    await fillEmail('aluno@exemplo.test');
    fireEvent.click(screen.getByRole('checkbox', { name: 'Aluno' }));
    expect(screen.getByRole('checkbox', { name: 'Treinador' })).not.toBeChecked();
    const select = await screen.findByLabelText(/Treinador do aluno/);
    await screen.findByRole('option', { name: 'Treinadora Exemplo' });
    fireEvent.change(select, { target: { value: coach.id } });
    fireEvent.click(screen.getByRole('checkbox', { name: ADULT }));
    send();
    await screen.findByText('Convite enviado.');
    expect(sent).toEqual({ email: 'aluno@exemplo.test', roles: { admin: false, coach: false, athlete: true }, coachId: coach.id, adultConfirmed: true });
  });
  it('aluno: sem a caixa de 18 anos ou mais marcada, o botão não envia; marcada, envia adultConfirmed: true', async () => {
    serve();
    const sent: unknown[] = [];
    server.use(http.post(`${B}/team/invites`, async ({ request }) => { sent.push(await request.json()); return HttpResponse.json(invite(9), { status: 201 }); }));
    render(<TeamInvites />);
    await fillEmail('aluno2@exemplo.test');
    fireEvent.click(screen.getByRole('checkbox', { name: 'Aluno' }));
    const adult = screen.getByRole('checkbox', { name: ADULT });
    expect(adult).not.toBeChecked();
    expect(adult).toBeRequired();
    send();
    expect(screen.getByText('Marque a confirmação de idade para convidar um aluno.')).toBeInTheDocument();
    expect(adult).toHaveAttribute('aria-invalid', 'true');
    expect(adult).toHaveFocus();
    await new Promise((r) => setTimeout(r, 20));
    expect(sent).toHaveLength(0);
    fireEvent.click(adult);
    expect(screen.queryByText('Marque a confirmação de idade para convidar um aluno.')).toBeNull();
    send();
    await screen.findByText('Convite enviado.');
    expect(sent).toEqual([{ email: 'aluno2@exemplo.test', roles: { admin: false, coach: false, athlete: true }, adultConfirmed: true }]);
    expect(screen.getByRole('checkbox', { name: ADULT })).not.toBeChecked(); // o próximo convite pede a confirmação de novo
  });
  it('convite de treinador não mostra a caixa de idade e não manda adultConfirmed', async () => {
    serve();
    let sent: unknown;
    server.use(http.post(`${B}/team/invites`, async ({ request }) => { sent = await request.json(); return HttpResponse.json(invite(10), { status: 201 }); }));
    render(<TeamInvites />);
    await fillEmail('treinador@exemplo.test');
    expect(screen.queryByRole('checkbox', { name: ADULT })).toBeNull();
    send();
    await screen.findByText('Convite enviado.');
    expect(sent).toEqual({ email: 'treinador@exemplo.test', roles: { admin: false, coach: true, athlete: false } });
  });
  it('a API recusa o convite de aluno sem a confirmação (422): a mensagem aparece na caixa de idade', async () => {
    serve();
    server.use(http.post(`${B}/team/invites`, () => apiError('VALIDATION_FAILED', 422)));
    render(<TeamInvites />);
    await fillEmail('aluno3@exemplo.test');
    fireEvent.click(screen.getByRole('checkbox', { name: 'Aluno' }));
    fireEvent.click(screen.getByRole('checkbox', { name: ADULT }));
    send();
    expect(await screen.findByText('Marque a confirmação de idade para convidar um aluno.')).toBeInTheDocument();
  });
  it('reenvio de convite de aluno antigo, sem a confirmação (422): pede para revogar e criar outro', async () => {
    serve([invite(11, { roles: { admin: false, coach: false, athlete: true } })]);
    server.use(http.post(`${B}/team/invites/${ID(11)}/resend`, () => apiError('VALIDATION_FAILED', 422)));
    render(<TeamInvites />);
    fireEvent.click(await screen.findByRole('button', { name: 'Reenviar o convite de c11@exemplo.test' }));
    expect(await screen.findByText('c11@exemplo.test: Este convite de aluno não tem a confirmação de idade. Revogue o convite e crie outro.')).toBeInTheDocument();
  });
  it('EMAIL_IN_USE aparece ao lado do e-mail; sem papel e e-mail vazio são recusados no campo', async () => {
    serve();
    server.use(http.post(`${B}/team/invites`, () => apiError('EMAIL_IN_USE', 409)));
    render(<TeamInvites />);
    const email = await screen.findByLabelText('E-mail da pessoa');
    send();
    expect(email).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByText('Preencha este campo.')).toBeInTheDocument();
    fireEvent.change(email, { target: { value: 'x@exemplo.test' } });
    send();
    expect(await screen.findByText('Não foi possível usar este e-mail.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('checkbox', { name: 'Treinador' }));
    send();
    expect(screen.getByText('Escolha pelo menos um papel.')).toBeInTheDocument();
  });
  it('MAIL_FAILED: avisa que o convite foi gravado e recarrega a lista; a próxima ação usa chave nova', async () => {
    let lists = 0;
    server.use(http.get(`${B}/team/invites`, () => { lists += 1; return list([]); }), http.get(`${B}/team/users`, () => list([coach])));
    const keys: (string | null)[] = [];
    server.use(http.post(`${B}/team/invites`, ({ request }) => { keys.push(request.headers.get('idempotency-key')); return apiError('MAIL_FAILED', 502); }));
    render(<TeamInvites />);
    await fillEmail('x@exemplo.test');
    send();
    expect(await screen.findByText(/O convite foi gravado, mas não foi possível enviar o e-mail/)).toBeInTheDocument();
    await waitFor(() => expect(lists).toBe(2));
    send();
    await waitFor(() => expect(keys).toHaveLength(2));
    expect(keys[1]).not.toBe(keys[0]);
  });
});
