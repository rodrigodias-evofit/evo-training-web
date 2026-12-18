'use client';
import { useActionState } from 'react';
import { messages } from '@/lib/messages.pt-BR';
import { Field, fieldClass } from '@/features/shared';

export type LoginState = { error: 'invalid' | 'error'; email: string; retryAfterSec: number | null } | null;

export function LoginForm({ loginAction, notice }: { loginAction: (state: LoginState, form: FormData) => Promise<LoginState>; notice?: string }) {
  const [state, action, pending] = useActionState<LoginState, FormData>(loginAction, null);
  return (
    <form action={action} className="space-y-4" noValidate>
      {notice && !state && <p role="status" className="text-sm font-medium">{notice}</p>}
      {state && (
        <p role="alert" className="text-sm gg-error">
          {state.error === 'invalid' ? messages.login.invalid : messages.login.error}
          {state.retryAfterSec !== null && ` ${messages.login.locked(state.retryAfterSec)}`}
        </p>
      )}
      <div>
        <label htmlFor="email" className="block">{messages.login.email}</label>
        <input id="email" name="email" type="email" autoComplete="username" required defaultValue={state?.email ?? ''} className={fieldClass} />
      </div>
      <Field id="password" label={messages.login.password} name="password" type="password" autoComplete="current-password" required className={fieldClass} />
      <button type="submit" disabled={pending} className="w-full gg-primary">
        {messages.login.submit}
      </button>
    </form>
  );
}
