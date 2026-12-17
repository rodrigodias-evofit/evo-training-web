// Regera os tipos num arquivo temporário e compara com src/api/schema.d.ts. Diferença reprova.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const dir = mkdtempSync(join(tmpdir(), 'evo-contract-'));
const out = join(dir, 'schema.d.ts');
try {
  execFileSync('node', ['node_modules/openapi-typescript/bin/cli.js', 'contract/openapi.json', '-o', out], { stdio: 'pipe' });
  if (readFileSync(out, 'utf8') !== readFileSync('src/api/schema.d.ts', 'utf8')) {
    console.error('contract:check REPROVADO: src/api/schema.d.ts difere de contract/openapi.json. Rode `yarn api:types`.');
    process.exit(1);
  }
  console.log('contract:check ok');
} finally {
  rmSync(dir, { recursive: true, force: true });
}
