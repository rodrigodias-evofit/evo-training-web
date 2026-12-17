'use server';
import { redirect } from 'next/navigation';
import { client } from '@/api/client';
import { setSession } from '@/lib/session';
import type { LoginState } from '@/features/auth/login-form';

export async function loginAction(_: LoginState, form: FormData): Promise<LoginState> {
  const email = String(form.get('email') ?? '');
  let result;
  try {
    result = await client.POST('/v1/auth/login', {
      body: { email, password: String(form.get('password') ?? ''), client: 'web' },
    });
  } catch {
    return { error: 'error', email };
  }
  const { data, response } = result;
  if (!data) return { error: response.status === 401 ? 'invalid' : 'error', email };
  await setSession(data.token);
  redirect('/athletes');
}
