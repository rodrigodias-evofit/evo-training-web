// HIST-ET-020: liga o e2e do ciclo à pilha real da API (scripts/e2e-stack.mjs up e scripts/e2e-seed.mjs, no repositório da API).
// O playwright.config.ts sobe o servidor falso (4317) e o `next start` da 4311 apontando para ele. Este auxiliar sobe um SEGUNDO
// `next start`, numa porta própria (E2E_WEB_PORT, padrão 4321), com API_BASE_URL na API real, e encerra só esse processo no fim.
// Lê test/e2e/out/.stack.json e seed.json da API (E2E_API_DIR, padrão ../evo-training-api-w020 ou ../evo-training-api). O segredo do PDF não é lido.
import { spawn, type ChildProcess } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';

const webRoot = resolve(new URL('../..', import.meta.url).pathname);

function apiDir(): string {
  if (process.env.E2E_API_DIR) return resolve(process.env.E2E_API_DIR);
  const sibling = resolve(webRoot, '..', basename(webRoot).replace('evo-training-web', 'evo-training-api'));
  return existsSync(sibling) ? sibling : resolve(webRoot, '..', 'evo-training-api');
}

export interface Person { id: string; email: string; name: string }
export interface Team { name: string; teamId: string; admin: Person; coach: Person; athlete: Person }
export interface Seed { password: string; apiUrl: string; A: Team; B: Team }

const out = () => join(apiDir(), 'test', 'e2e', 'out');

/** A pilha está de pé? Sem ela, o teste é pulado; com E2E_REQUIRE_STACK=1, o teste falha (a pilha completa define essa variável). */
export const stackReady = existsSync(join(out(), '.stack.json')) && existsSync(join(out(), 'seed.json'));

/** Semente e endereço da API real. Falha com mensagem clara se a pilha não estiver de pé. */
export function readStack(): { seed: Seed; apiUrl: string } {
  const stackFile = join(out(), '.stack.json');
  const seedFile = join(out(), 'seed.json');
  if (!existsSync(stackFile) || !existsSync(seedFile)) throw new Error('pilha e2e fora do ar: no repositório da API, rode scripts/e2e-stack.mjs up e scripts/e2e-seed.mjs');
  const { apiUrl } = JSON.parse(readFileSync(stackFile, 'utf8')) as { apiUrl: string };
  return { seed: JSON.parse(readFileSync(seedFile, 'utf8')) as Seed, apiUrl };
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Sobe `next start` (build de produção: exige `yarn build`) apontando para a API real. Devolve a base e a função que o encerra. */
export async function startWeb(apiUrl: string): Promise<{ base: string; stop: () => Promise<void> }> {
  const port = Number(process.env.E2E_WEB_PORT ?? 4321);
  const base = `http://127.0.0.1:${port}`;
  try {
    await fetch(`${base}/login`);
    throw new Error(`a porta ${port} já está ocupada; use E2E_WEB_PORT`);
  } catch (e) {
    if ((e as Error).message.includes('ocupada')) throw e;
  }
  const child: ChildProcess = spawn(process.execPath, [join(webRoot, 'node_modules', 'next', 'dist', 'bin', 'next'), 'start', '-p', String(port), '-H', '127.0.0.1'], {
    cwd: webRoot,
    env: { ...process.env, API_BASE_URL: apiUrl, COOKIE_SECURE: 'true', NODE_ENV: 'production' }, // COOKIE_SECURE=false com produção não sobe
    stdio: 'ignore',
  });
  const stop = async () => {
    if (child.exitCode !== null) return;
    child.kill('SIGTERM');
    for (let i = 0; i < 50 && child.exitCode === null; i++) await sleep(100);
    if (child.exitCode === null) child.kill('SIGKILL');
  };
  for (let i = 0; i < 120; i++) {
    if (child.exitCode !== null) throw new Error(`next start saiu com ${child.exitCode}`);
    try {
      if ((await fetch(`${base}/login`)).ok) return { base, stop };
    } catch { /* ainda subindo */ }
    await sleep(500);
  }
  await stop();
  throw new Error(`next start não respondeu em ${base}/login em 60 s`);
}
