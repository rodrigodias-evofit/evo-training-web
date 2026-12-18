import { envProblems } from '@/lib/env-check';

/**
 * O Next chama esta função uma vez ao subir o servidor. Ambiente inválido impede a subida: no servidor Node o processo sai com código 1
 * (só lançar o erro deixaria o servidor de pé respondendo 500 a tudo).
 */
export function register() {
  const problems = envProblems(process.env);
  if (problems.length === 0) return;
  const message = `Ambiente da web inválido: ${problems.join(' ')}`;
  if (process.env.NEXT_RUNTIME !== 'nodejs') throw new Error(message);
  console.error(message);
  process.exit(1);
}
