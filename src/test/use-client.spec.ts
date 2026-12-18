import { globSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// Auditoria final: componente com evento (onClick=, onChange=…) ou gancho do React (useState, useId…) só roda no navegador.
// Ele precisa declarar 'use client' na primeira linha. Sem isso, funciona só por acaso, enquanto todo chamador for de cliente.
const ROOT = process.cwd(); // o vitest roda na raiz do repositório
const CLIENT_ONLY = /\bon[A-Z][A-Za-z]*=\{|\buse[A-Z][A-Za-z]*\(/;
/** Exceções, cada uma com o motivo. */
const ALLOWED: Record<string, string> = {
  // Estados de tela usados também por layouts de servidor (StateForbidden). O botão só aparece quando um chamador de cliente passa `action`.
  'src/components/states/index.tsx': 'compartilhado entre servidor e cliente; o evento vem só de chamador de cliente',
};

describe("diretiva 'use client'", () => {
  const files = globSync('src/**/*.tsx', { cwd: ROOT }).filter((f) => !f.endsWith('.spec.tsx')).map((f) => f.split('\\').join('/'));
  it('a varredura acha os arquivos', () => {
    expect(files.length).toBeGreaterThan(50);
    expect(files).toContain('src/features/week-review/category-filter.tsx');
  });
  it('todo .tsx com evento ou gancho declara use client (salvo exceção com motivo)', () => {
    const missing = files.filter((f) => {
      const src = readFileSync(`${ROOT}/${f}`, 'utf8');
      return CLIENT_ONLY.test(src) && !/^'use client';/.test(src) && !(f in ALLOWED);
    });
    expect(missing).toEqual([]);
  });
});
