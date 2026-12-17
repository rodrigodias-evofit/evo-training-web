import { describe, expect, it } from 'vitest';
import { createKeyHolder } from './idempotency';

const counter = () => { let n = 0; return () => `chave-${++n}`; };

describe('Idempotency-Key do convite', () => {
  it('repete a mesma chave quando os dados são os mesmos (falha de rede e nova tentativa)', () => {
    const h = createKeyHolder(counter());
    const a = h.keyFor({ email: 'a@exemplo.test' });
    expect(h.keyFor({ email: 'a@exemplo.test' })).toBe(a);
  });
  it('troca a chave quando a pessoa muda os dados', () => {
    const h = createKeyHolder(counter());
    const a = h.keyFor({ email: 'a@exemplo.test', roles: { coach: true } });
    const b = h.keyFor({ email: 'b@exemplo.test', roles: { coach: true } });
    expect(b).not.toBe(a);
    expect(h.keyFor({ email: 'b@exemplo.test', roles: { coach: true } })).toBe(b);
  });
  it('depois de concluir, a próxima ação usa chave nova mesmo com os mesmos dados', () => {
    const h = createKeyHolder(counter());
    const a = h.keyFor('x');
    h.done();
    expect(h.keyFor('x')).not.toBe(a);
  });
});
