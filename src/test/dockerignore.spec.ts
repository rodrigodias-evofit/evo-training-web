import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

// O vitest roda na raiz do repositório.
const root = (p: string) => join(process.cwd(), p);

describe('contexto do docker build', () => {
  it('o Dockerfile copia a pasta inteira, então o .dockerignore tira segredo, histórico e arquivo gerado', () => {
    expect(readFileSync(root('Dockerfile'), 'utf8')).toMatch(/^COPY \. \.$/m);
    expect(existsSync(root('.dockerignore'))).toBe(true);
    const lines = new Set(readFileSync(root('.dockerignore'), 'utf8').split('\n').map((l) => l.trim()));
    const required = ['.env*', '.git', 'node_modules', '.next', 'test-results', 'playwright-report', 'e2e/out', '*.pem', 'graphify-out', '.dev'];
    expect(required.filter((r) => !lines.has(r))).toEqual([]);
    expect([...lines].filter((l) => l.startsWith('!'))).toEqual([]);
  });
});
