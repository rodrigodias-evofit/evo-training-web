import { describe, expect, it } from 'vitest';
import config from '../../next.config';
import { buildCsp } from '@/proxy';

/** Auditoria final: cabeçalhos de segurança de toda página e diretivas da CSP. */
describe('cabeçalhos de segurança', () => {
  const all = async () => {
    const rules = await config.headers!();
    const every = rules.find((r) => r.source === '/:path*');
    return Object.fromEntries((every?.headers ?? []).map((h) => [h.key, h.value]));
  };
  it('toda página leva Cross-Origin-Opener-Policy: same-origin', async () => {
    expect((await all())['Cross-Origin-Opener-Policy']).toBe('same-origin');
  });
  it('HSTS segue sem preload (depende do domínio do dono) e com includeSubDomains', async () => {
    const hsts = (await all())['Strict-Transport-Security'];
    expect(hsts).toBe('max-age=63072000; includeSubDomains');
    expect(hsts).not.toMatch(/preload/);
  });
  it('mantém nosniff, Referrer-Policy e Permissions-Policy', async () => {
    const h = await all();
    expect(h['X-Content-Type-Options']).toBe('nosniff');
    expect(h['Referrer-Policy']).toBe('strict-origin-when-cross-origin');
    expect(h['Permissions-Policy']).toBe('camera=(), microphone=(), geolocation=()');
  });
  it("CSP com object-src 'none', base-uri 'self', frame-ancestors 'none' e form-action 'self', em produção e fora dela", () => {
    for (const dev of [false, true]) {
      const csp = buildCsp('n', dev).split('; ');
      expect(csp).toContain("object-src 'none'");
      expect(csp).toContain("base-uri 'self'");
      expect(csp).toContain("frame-ancestors 'none'");
      expect(csp).toContain("form-action 'self'");
    }
  });
});
