import { apiServer } from '@/api/server';

/** Só o treinador cria e muda turmas; o administrador só lê. A API recusa quem não pode, a tela só esconde os botões. */
export async function canEditCohorts(): Promise<boolean> {
  try {
    return (await (await apiServer()).GET('/v1/me')).data?.roles.coach === true;
  } catch {
    return false;
  }
}
