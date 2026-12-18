import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, test } from '@playwright/test';
import { loginStates, openAndSettle, routes, type Who } from './routes.manifest';

// HIST-ET-028, critério 11: alvo de toque de 44 × 44 pontos a 360 px. Mede `button`, `a`, `input`, `select`, `textarea` e
// `[role=button]` visíveis. Controle primário (botão, campo de formulário e link de menu) abaixo de 44 reprova a rota.
// Link no meio do texto é secundário: aparece como aviso no relatório e não reprova.
// Relatório: e2e/out/touch-targets-report.json (fora do Git).

type Small = { route: string; name: string; kind: 'primary' | 'secondary'; tag: string; width: number; height: number };
const MIN = 44;
const REPORT = fileURLToPath(new URL('./out/touch-targets-report.json', import.meta.url));

test.use({ viewport: { width: 360, height: 800 } });
let states: Awaited<ReturnType<typeof loginStates>>;
const found: Small[] = [];
const checked: string[] = [];
test.beforeAll(async ({ browser }) => { states = await loginStates(browser); });
test.afterAll(() => {
  mkdirSync(fileURLToPath(new URL('./out/', import.meta.url)), { recursive: true });
  writeFileSync(REPORT, `${JSON.stringify({
    minimum: MIN, viewport: '360x800', routes: checked,
    primary: found.filter((s) => s.kind === 'primary'), secondary: found.filter((s) => s.kind === 'secondary'),
  }, null, 2)}\n`);
});

for (const r of routes) {
  test(`${r.pattern} (${r.who}): controles primários com 44 × 44`, async ({ browser }) => {
    test.skip(r.path === null, 'sem id; viewport-360.spec.ts reprova o manifesto');
    const ctx = await browser.newContext({ viewport: { width: 360, height: 800 }, storageState: states[r.who as Who] });
    const page = await ctx.newPage();
    try {
      await openAndSettle(page, r.path!);
      const small = await page.evaluate((min) => {
        const out: { name: string; kind: 'primary' | 'secondary'; tag: string; width: number; height: number }[] = [];
        const els = document.querySelectorAll<HTMLElement>('button, a[href], input:not([type=hidden]), select, textarea, [role=button]');
        for (const el of els) {
          if (!el.checkVisibility({ visibilityProperty: true, opacityProperty: true })) continue;
          let b = el.getBoundingClientRect();
          // Fora da vista: tamanho de 1 px (`sr-only`) ou posição fora da página (o "Pular para o conteúdo" sem foco fica em left: -9999px).
          if (b.width <= 1 || b.height <= 1 || b.right <= 0 || b.bottom <= 0) continue;
          const input = el as HTMLInputElement;
          if (el.tagName === 'INPUT' && (input.type === 'checkbox' || input.type === 'radio')) {
            // A caixa de marcar é tocada pelo rótulo: vale o maior dos dois.
            const label = el.closest('label') ?? (el.id ? document.querySelector<HTMLElement>(`label[for="${CSS.escape(el.id)}"]`) : null);
            const l = label?.getBoundingClientRect();
            if (l && l.width * l.height > b.width * b.height) b = l;
          }
          if (b.width >= min - 0.5 && b.height >= min - 0.5) continue;
          const inMenu = el.closest('nav') !== null;
          const kind = el.tagName === 'A' && !inMenu ? 'secondary' : 'primary';
          const name = (el.getAttribute('aria-label') ?? el.textContent ?? el.getAttribute('name') ?? el.id ?? '').trim().replace(/\s+/g, ' ').slice(0, 60);
          out.push({ name, kind, tag: el.tagName.toLowerCase(), width: Math.round(b.width), height: Math.round(b.height) });
        }
        return out;
      }, MIN);
      checked.push(r.path!);
      found.push(...small.map((s) => ({ route: r.path!, ...s })));
      expect(small.filter((s) => s.kind === 'primary'), `${r.path}: controle primário abaixo de ${MIN} × ${MIN}`).toEqual([]);
    } finally {
      await ctx.close();
    }
  });
}
