'use server';
import { apiServer } from '@/api/server';
import type { ResetConfirmResult, ResetRequestResult } from '@/features/team';

const codeOf = (body: unknown): string | null => {
  const c = (body as { error?: { code?: unknown } } | undefined)?.error?.code;
  return typeof c === 'string' ? c : null;
};

export async function requestResetAction(email: string): Promise<ResetRequestResult> {
  try {
    const { response } = await (await apiServer(null)).POST('/v1/auth/password-reset/request', { body: { email: String(email).trim().slice(0, 254) } });
    if (response.status === 202) return { ok: true };
    if (response.status === 400) return { ok: false, reason: 'validation' };
    return { ok: false, reason: response.status === 429 ? 'limited' : 'error' };
  } catch {
    return { ok: false, reason: 'error' };
  }
}

export async function confirmResetAction(token: string, password: string): Promise<ResetConfirmResult> {
  try {
    const { error, response } = await (await apiServer(null)).POST('/v1/auth/password-reset/confirm', {
      body: { token: String(token).slice(0, 200), newPassword: String(password).slice(0, 128) },
    });
    if (response.status === 204) return { ok: true };
    const code = codeOf(error);
    if (response.status === 410 || code === 'TOKEN_INVALID') return { ok: false, reason: 'invalid' };
    if (code === 'PASSWORD_WEAK') return { ok: false, reason: 'weak' };
    return { ok: false, reason: response.status === 429 ? 'limited' : 'error' };
  } catch {
    return { ok: false, reason: 'error' };
  }
}
