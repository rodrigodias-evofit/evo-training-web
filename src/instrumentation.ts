import { assertWebEnv } from '@/lib/env-check';

/** O Next chama esta função uma vez ao subir o servidor. Ambiente inválido impede a subida. */
export function register() {
  assertWebEnv();
}
