'use server';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { apiServer } from '@/api/server';
import { deviceLabelFrom } from '@/lib/device-label';
import { setSession } from '@/lib/session';
import type { LoginState } from '@/features/auth';

const retryOf = (body: unknown): number | null => {
  const s = (body as { error?: { retryAfterSec?: unknown } } | undefined)?.error?.retryAfterSec;
  return typeof s === 'number' && s > 0 ? s : null;
};

export async function loginAction(_: LoginState, form: FormData): Promise<LoginState> {
  const email = String(form.get('email') ?? '');
  const deviceLabel = deviceLabelFrom((await headers()).get('user-agent')); // L-85: monta o rótulo no servidor da web
  let token: string;
  try {
    const { data, error, response } = await (await apiServer(null)).POST('/v1/auth/login', {
      body: { email, password: String(form.get('password') ?? ''), client: 'web', ...(deviceLabel ? { deviceLabel } : {}) },
    });
    if (!data) return { error: response.status === 401 ? 'invalid' : 'error', email, retryAfterSec: retryOf(error) };
    token = data.token;
  } catch {
    return { error: 'error', email, retryAfterSec: null };
  }
  await setSession(token);
  let dest = '/athletes';
  try {
    const me = await (await apiServer(token)).GET('/v1/me');
    if ((me.data?.termsPending.length ?? 0) > 0) dest = '/privacy/terms';
  } catch {
    // Sem resposta de /v1/me: o layout confere os termos na próxima tela.
  }
  redirect(dest);
}
