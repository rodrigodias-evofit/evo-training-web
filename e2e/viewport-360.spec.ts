import { expect, test } from '@playwright/test';
import { loginStates, openAndSettle, routes, type Who } from './routes.manifest';

// HIST-ET-028, critério 11 (L-11): toda tela da web cabe em 360 px sem rolagem horizontal da página.
// Só pode passar da borda o que está dentro de um contêiner com rolagem lateral própria (`overflow-x: auto` ou `scroll`)
// ou recortado por um ancestral (`hidden` ou `clip`, como o cabeçalho `sr-only` das tabelas que viram cartões).

test.use({ viewport: { width: 360, height: 800 } });
let states: Awaited<ReturnType<typeof loginStates>>;
test.beforeAll(async ({ browser }) => { states = await loginStates(browser); });

test('o manifesto cobre todas as telas e cada rota dinâmica tem um id do servidor falso', () => {
  expect(routes.length).toBeGreaterThan(25);
  expect(routes.filter((r) => r.path === null).map((r) => r.file), 'rota dinâmica sem id em e2e/routes.manifest.ts').toEqual([]);
  expect(routes.map((r) => r.pattern)).toContain('/team/ai');
});

for (const r of routes) {
  test(`${r.pattern} (${r.who}) cabe em 360 px`, async ({ browser }) => {
    test.skip(r.path === null, 'sem id; o teste do manifesto já reprova');
    const ctx = await browser.newContext({ viewport: { width: 360, height: 800 }, storageState: states[r.who as Who] });
    const page = await ctx.newPage();
    try {
      await openAndSettle(page, r.path!);
      const result = await page.evaluate(() => {
        const inner = window.innerWidth;
        const contained = (el: Element | null): boolean => {
          for (let e = el; e && e !== document.body && e !== document.documentElement; e = e.parentElement) { // body e html não contam
            const ox = getComputedStyle(e).overflowX;
            if (ox !== 'visible') return true; // auto, scroll, hidden ou clip: o resto não aparece fora da tela
          }
          return false;
        };
        const out: string[] = [];
        for (const el of document.body.querySelectorAll('*')) {
          if (!el.checkVisibility({ visibilityProperty: true })) continue;
          const b = el.getBoundingClientRect();
          if (b.width === 0 || b.right <= inner + 1 || contained(el.parentElement)) continue;
          const name = (el.getAttribute('aria-label') ?? el.textContent ?? '').trim().replace(/\s+/g, ' ').slice(0, 50);
          out.push(`${el.tagName.toLowerCase()}${el.id ? `#${el.id}` : ''} "${name}" right=${Math.round(b.right)}`);
        }
        return { scrollWidth: document.documentElement.scrollWidth, inner, out: out.slice(0, 20) };
      });
      expect(result.out, `${r.path}: elementos fora da tela`).toEqual([]);
      expect(result.scrollWidth, `${r.path}: a página rola na horizontal`).toBeLessThanOrEqual(result.inner);
    } finally {
      await ctx.close();
    }
  });
}
