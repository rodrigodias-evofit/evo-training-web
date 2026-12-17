import { beforeEach, describe, expect, it, vi } from 'vitest';
import { identityHeaders } from './identity-headers';

const SECRET = 's'.repeat(32);
const from = (xff?: string) => identityHeaders(new Headers(xff ? { 'x-forwarded-for': xff } : {}));

describe('identityHeaders (L-81)', () => {
  beforeEach(() => { vi.stubEnv('TRUST_PROXY', 'true'); vi.stubEnv('WEB_SHARED_SECRET', SECRET); });

  it('envia o último endereço, que é o do nosso proxy, e não o que o cliente inventou', () => {
    expect(from('1.1.1.1, 203.0.113.7')).toMatchObject({ 'x-evo-client-ip': '203.0.113.7', 'x-evo-web-key': SECRET });
    expect(from('2001:db8::1')).toMatchObject({ 'x-evo-client-ip': '2001:db8::1' });
  });
  it.each([undefined, 'lixo', '203.0.113.7, lixo', '203.0.113.7:80'])('sem IP válido não envia IP nem chave: %s', (xff) => {
    expect(from(xff)).toEqual({ 'x-evo-client': 'web/0.4.0' });
  });
  it('sem proxy confiável, o cabeçalho do cliente não vale', () => {
    vi.stubEnv('TRUST_PROXY', 'false');
    expect(from('203.0.113.7')).toEqual({ 'x-evo-client': 'web/0.4.0' });
  });
  it('com proxy confiável e sem chave forte, falha de forma clara', () => {
    vi.stubEnv('WEB_SHARED_SECRET', 'curta');
    expect(() => from('203.0.113.7')).toThrow('WEB_SHARED_SECRET');
  });
});
