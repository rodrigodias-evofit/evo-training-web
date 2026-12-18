/**
 * Checagem de ambiente da web, feita uma vez quando o servidor sobe (src/instrumentation.ts).
 * Devolve a lista de problemas; lista vazia quer dizer ambiente aceito.
 */
export function envProblems(env: Record<string, string | undefined>): string[] {
  const out: string[] = [];
  if (env.NODE_ENV === 'production' && env.COOKIE_SECURE === 'false')
    out.push('COOKIE_SECURE=false não vale com NODE_ENV=production: o cookie da sessão precisa de Secure (__Host-evo_session).');
  return out;
}

/** Recusa subir com ambiente inválido. A mensagem cita só o nome da variável, nunca um valor secreto. */
export function assertWebEnv(env: Record<string, string | undefined> = process.env): void {
  const problems = envProblems(env);
  if (problems.length > 0) throw new Error(`Ambiente da web inválido: ${problems.join(' ')}`);
}
