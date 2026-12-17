'use server';
import { redirect } from 'next/navigation';
import { apiServer } from '@/api/server';
import { clearSession } from '@/lib/session';

/** Sair: avisa a API e apaga o cookie. O cookie sai mesmo quando a API falha. */
export async function logoutAction(): Promise<void> {
  try {
    await (await apiServer()).POST('/v1/auth/logout');
  } catch {
    // API fora do ar ou sessão já revogada: o cookie local sai do mesmo jeito.
  } finally {
    await clearSession();
  }
  redirect('/login');
}
