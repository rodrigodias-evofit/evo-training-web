import { messages } from '@/lib/messages.pt-BR';

/** Estado de sessão revogada ou vencida. A página também já foi mandada ao login. */
export function SessionRevoked() {
  return (
    <div role="alert" className="mx-auto max-w-md p-6 text-center">
      <h2 className="text-lg font-semibold">{messages.session.revoked}</h2>
      <p className="mt-2 text-sm">{messages.session.revokedHelp}</p>
      <a href="/login/expired?motivo=revogada" className="mt-4 inline-flex min-h-11 min-w-11 items-center justify-center rounded bg-[var(--accent)] px-4 py-2 text-[var(--accent-fg)] focus-visible:outline-2 focus-visible:outline-offset-2">
        {messages.session.signIn}
      </a>
    </div>
  );
}
