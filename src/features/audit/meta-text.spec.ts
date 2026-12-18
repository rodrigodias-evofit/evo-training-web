import { describe, expect, it } from 'vitest';
import { metaText } from './meta-text';

const ctx = { userName: (id: string | null) => ({ c1: 'Treinador Um', c2: 'Treinador Dois' } as Record<string, string>)[id ?? ''] ?? 'Usuário removido' };
const t = (action: string, meta: unknown) => metaText(action, meta, ctx);

describe('texto curto do meta', () => {
  it('troca de treinador mostra "de X para Y" com os nomes', () => {
    expect(t('link.change', { fromCoachId: 'c1', toCoachId: 'c2' })).toBe('de Treinador Um para Treinador Dois');
    expect(t('link.change', { fromCoachId: null, toCoachId: 'c2' })).toBe('de Sem treinador para Treinador Dois');
    expect(t('link.change', { fromCoachId: 'zz', toCoachId: 'c2' })).toBe('de Usuário removido para Treinador Dois');
  });
  it('estado do usuário, papéis, autorização e chave geral', () => {
    expect(t('user.disable', { to: 'disabled' })).toBe('Novo estado: desativado');
    expect(t('user.role_change', { isAdmin: true, isCoach: true, prevIsAdmin: false, prevIsCoach: true })).toBe('Administrador: de não para sim');
    expect(t('consent.revoke', { kind: 'health', textVersion: 2, eraseData: true })).toBe('Autorização: Saúde; Texto, versão: 2; Dados apagados: sim');
    expect(t('flag.change', { key: 'real_photo_ai', enabled: false })).toBe('Chave: Foto real com IA; desligada');
    expect(t('invite.create', { roles: { isAdmin: false, isCoach: true, isAthlete: false }, resend: true })).toBe('Papéis: Treinador; Reenvio');
    expect(t('invite.create', { roles: { isAdmin: false, isCoach: false, isAthlete: true }, resend: false, adultConfirmed: true })).toBe(
      'Papéis: Aluno; Idade de 18 anos ou mais confirmada',
    );
    expect(t('auth.login_failed', { client: 'web', locked: true })).toBe('Aparelho: navegador; Conta bloqueada: sim');
  });
  it('só aparecem os pares da lista: e-mail, id de sessão e campo extra nunca saem', () => {
    const text = t('auth.login', { client: 'mobile', sessionId: '0190a000-0000-7000-8000-0000000000f1', email: 'a@exemplo.test', token: 'segredo' });
    expect(text).toBe('Aparelho: aplicativo');
    expect(t('auth.logout', { sessionId: 'x', email: 'a@exemplo.test' })).toBe('');
    expect(t('export.request', {})).toBe('');
    expect(t('authz.denied', { rule: 'access:x', method: 'GET', route: '/v1/athletes/:athleteId', body: 'a@exemplo.test' })).toBe('Rota: GET /v1/athletes/:athleteId');
    expect(t('authz.denied', { method: 'GET', route: '/v1/x?email=a@exemplo.test' })).toBe(''); // rota com formato fora do padrão não é mostrada
  });
  it('ação desconhecida, meta que não é objeto e valor fora da lista não mostram nada', () => {
    expect(t('acao.nova', { a: 1 })).toBe('');
    expect(t('constructor', { a: 1 })).toBe('');
    expect(t('auth.login', null)).toBe('');
    expect(t('auth.login', 'a@exemplo.test')).toBe('');
    expect(t('auth.login', { client: 'a@exemplo.test' })).toBe('');
  });
});
