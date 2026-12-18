import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

// Cadeia de suprimentos: instalação sem script, atualização semanal, dono dos caminhos sensíveis,
// imagens presas por digest, teste de vida na imagem e auditoria que reprova achado alto.
// O vitest roda na raiz do repositório.
const read = (p: string) => readFileSync(join(process.cwd(), p), 'utf8');

describe('cadeia de suprimentos', () => {
  it('o Yarn não roda script de instalação, e nenhum pacote foi liberado sem motivo', () => {
    expect(read('.yarnrc.yml')).toMatch(/^enableScripts: false$/m);
    const pkg = JSON.parse(read('package.json')) as { dependenciesMeta?: object };
    expect(pkg.dependenciesMeta ?? {}).toEqual({});
  });

  it('o Dependabot olha Yarn, GitHub Actions e Docker toda semana, com poucos pedidos abertos', () => {
    const text = read('.github/dependabot.yml');
    for (const ecosystem of ['npm', 'github-actions', 'docker']) expect(text).toContain(`package-ecosystem: ${ecosystem}`);
    expect(text.match(/interval: weekly/g)).toHaveLength(3);
    const limits = [...text.matchAll(/open-pull-requests-limit: (\d+)/g)].map((m) => Number(m[1]));
    expect(limits).toHaveLength(3);
    for (const limit of limits) expect(limit).toBeLessThanOrEqual(3);
  });

  it('o CODEOWNERS dá ao dono o repositório inteiro e os caminhos de CI e de agentes', () => {
    const lines = read('.github/CODEOWNERS').split('\n').filter((l) => l && !l.startsWith('#'));
    for (const path of ['*', '/.github/', '/AGENTS.md', '/CLAUDE.md', '/.claude/', '/.vscode/', '/.cursor/', '/.mcp.json', '/.devcontainer/']) {
      expect(lines, path).toContain(`${path} @rodrigodias-evofit`);
    }
  });

  it('toda imagem base do Dockerfile tem tag e digest', () => {
    const froms = read('Dockerfile').split('\n').filter((l) => l.startsWith('FROM '));
    expect(froms).toHaveLength(2);
    for (const line of froms) expect(line, line).toMatch(/^FROM node:24\.24\.0-alpine@sha256:[0-9a-f]{64} AS \w+$/);
  });

  it('a imagem tem HEALTHCHECK numa rota pública da porta 4311', () => {
    const dockerfile = read('Dockerfile');
    expect(dockerfile).toMatch(/^HEALTHCHECK --interval=/m);
    expect(dockerfile).toContain("fetch('http://127.0.0.1:' + (process.env.PORT || 4311) + '/login')");
  });

  it('a auditoria de dependências reprova achado alto no CI e no verificar --full', () => {
    for (const path of ['.github/workflows/web.yml', 'scripts/verificar']) {
      const text = read(path);
      expect(text, path).toContain('yarn npm audit --severity high');
      expect(text, path).not.toContain('--severity critical');
    }
  });
});
