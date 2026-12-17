import { apiServer } from '@/api/server';

/** Só o treinador aprova e monta semana. Se não der para ler o papel, a tela esconde as ações e a API continua decidindo. */
export async function readIsCoach(): Promise<boolean> {
  try {
    const me = (await (await apiServer()).GET('/v1/me')).data;
    return me?.roles.coach === true;
  } catch {
    return false;
  }
}
