// Reprova: (1) import do interior de outra área de src/features/* (só src/features/<área>/index.ts é público);
// (2) import de src/app/** a partir de src/features/**.
// Uso: node scripts/check-boundaries.mjs [raiz] | node scripts/check-boundaries.mjs --self-test
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative, resolve, sep } from 'node:path';

const IMPORT = /(?:from|import)\s*\(?\s*['"]([^'"]+)['"]/g;

function walk(dir) {
  let out = [];
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) out = out.concat(walk(p));
    else if (/\.(ts|tsx|mjs|js)$/.test(name)) out.push(p);
  }
  return out;
}

export function check(root) {
  const features = join(root, 'src', 'features');
  const problems = [];
  let files = [];
  try { files = walk(features); } catch { return problems; }
  for (const file of files) {
    const rel = relative(features, file).split(sep);
    const area = rel[0];
    const src = readFileSync(file, 'utf8');
    for (const m of src.matchAll(IMPORT)) {
      const spec = m[1];
      let target = null; // caminho relativo a src/
      if (spec.startsWith('@/')) target = spec.slice(2);
      else if (spec.startsWith('.')) target = relative(join(root, 'src'), resolve(dirname(file), spec)).split(sep).join('/');
      if (target === null) continue;
      const parts = target.split('/');
      if (parts[0] === 'app') problems.push(`${relative(root, file)}: importa src/app (${spec})`);
      if (parts[0] === 'features' && parts[1] && parts[1] !== area) {
        const inner = parts.slice(2).filter((s) => s !== '');
        if (!(inner.length === 0 || (inner.length === 1 && /^index(\.\w+)?$/.test(inner[0])))) {
          problems.push(`${relative(root, file)}: importa o interior de outra área (${spec})`);
        }
      }
    }
  }
  return problems;
}

function selfTest() {
  const tmp = mkdtempSync(join(tmpdir(), 'evo-bound-'));
  const put = (p, c) => { mkdirSync(dirname(join(tmp, p)), { recursive: true }); writeFileSync(join(tmp, p), c); };
  try {
    put('src/features/a/index.ts', 'export const a = 1;\n');
    put('src/features/a/inner.ts', 'export const i = 1;\n');
    put('src/features/b/ok.ts', "import { a } from '@/features/a';\nimport { a as a2 } from '../a/index';\nimport x from './local';\n");
    if (check(tmp).length !== 0) throw new Error('fixture válida foi reprovada');
    put('src/features/b/bad1.ts', "import { i } from '@/features/a/inner';\n");
    put('src/features/b/bad2.ts', "import { p } from '@/app/page';\n");
    put('src/features/b/bad3.ts', "import { i } from '../a/inner';\n");
    const r = check(tmp);
    if (r.length !== 3) throw new Error(`esperava 3 reprovações, achei ${r.length}: ${r.join(' | ')}`);
    console.log('check-boundaries self-test ok');
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}

if (process.argv[2] === '--self-test') {
  selfTest();
} else if (import.meta.url === `file://${process.argv[1]}`) {
  const problems = check(resolve(process.argv[2] ?? '.'));
  if (problems.length) { console.error(problems.join('\n')); console.error('check-boundaries REPROVADO'); process.exit(1); }
  console.log('check-boundaries ok');
}
