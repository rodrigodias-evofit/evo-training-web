'use client';
import { useActionState } from 'react';
import { messages } from '@/lib/messages.pt-BR';

export type LoginState = { error: 'invalid' | 'error'; email: string } | null;

const field = 'mt-1 block min-h-11 w-full rounded border border-gray-500 px-3 py-2 focus-visible:outline-2 focus-visible:outline-offset-2';

export function LoginForm({ loginAction }: { loginAction: (state: LoginState, form: FormData) => Promise<LoginState> }) {
  const [state, action, pending] = useActionState<LoginState, FormData>(loginAction, null);
  return (
    <form action={action} className="space-y-4" noValidate>
      {state && (
        <p role="alert" className="text-sm font-medium text-red-800">
          {state.error === 'invalid' ? messages.login.invalid : messages.login.error}
        </p>
      )}
      <div>
        <label htmlFor="email" className="block text-sm font-medium">{messages.login.email}</label>
        <input id="email" name="email" type="email" autoComplete="username" required defaultValue={state?.email ?? ''} className={field} />
      </div>
      <div>
        <label htmlFor="password" className="block text-sm font-medium">{messages.login.password}</label>
        <input id="password" name="password" type="password" autoComplete="current-password" required className={field} />
      </div>
      <button type="submit" disabled={pending} className="min-h-11 min-w-11 w-full rounded bg-[var(--accent)] px-4 py-2 text-[var(--accent-fg)] focus-visible:outline-2 focus-visible:outline-offset-2">
        {messages.login.submit}
      </button>
    </form>
  );
}
