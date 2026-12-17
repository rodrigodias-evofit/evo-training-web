'use server';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { apiServer } from '@/api/server';
import type { AcceptInput, AcceptResult, InspectResult } from '@/features/team';
import { deviceLabelFrom } from '@/lib/device-label';
import { setSession } from '@/lib/session';

const codeOf = (body: unknown): string | null => {
  const c = (body as { error?: { code?: unknown } } | undefined)?.error?.code;
  return typeof c === 'string' ? c : null;
};

/** O código do convite viaja só no corpo do pedido (nunca no endereço), do servidor da web para a API. */
export async function inspectInviteAction(token: string): Promise<InspectResult> {
  try {
    const { data, response } = await (await apiServer(null)).POST('/v1/auth/invites/inspect', { body: { token: String(token).slice(0, 200) } });
    if (data) return { ok: true, info: data };
    if (response.status === 410 || response.status === 400) return { ok: false, reason: 'invalid' };
    return { ok: false, reason: response.status === 429 ? 'limited' : 'error' };
  } catch {
    return { ok: false, reason: 'error' };
  }
}

export async function acceptInviteAction(input: AcceptInput): Promise<AcceptResult | undefined> {
  const deviceLabel = deviceLabelFrom((await headers()).get('user-agent'));
  let token: string;
  try {
    const { data, error, response } = await (await apiServer(null)).POST('/v1/auth/invites/accept', {
      body: {
        token: String(input.token).slice(0, 200), name: input.name, password: input.password, acceptedDocs: input.acceptedDocs,
        client: 'web', ...(deviceLabel ? { deviceLabel } : {}),
      },
    });
    if (!data) {
      const code = codeOf(error);
      if (code === 'TOKEN_INVALID' || response.status === 410) return { ok: false, reason: 'invalid' };
      if (code === 'PASSWORD_WEAK') return { ok: false, reason: 'weak' };
      if (code === 'EMAIL_IN_USE') return { ok: false, reason: 'email_in_use' };
      if (code === 'AGE_UNDER_18') return { ok: false, reason: 'age' };
      if (response.status === 429) return { ok: false, reason: 'limited' };
      return { ok: false, reason: response.status === 400 || response.status === 422 ? 'validation' : 'error' };
    }
    token = data.token;
  } catch {
    return { ok: false, reason: 'error' };
  }
  await setSession(token);
  redirect('/athletes');
}
