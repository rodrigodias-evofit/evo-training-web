import { messages } from '@/lib/messages.pt-BR';

/** Estado de sessão revogada ou vencida. A página também já foi mandada ao login. */
export function SessionRevoked() {
  return (
    <div role="alert" className="gg-card mx-auto max-w-md p-6 text-center">
      <h2>{messages.session.revoked}</h2>
      <p className="mt-2 text-sm">{messages.session.revokedHelp}</p>
      <a href="/login/expired?motivo=revogada" className="mt-4 gg-primary">
        {messages.session.signIn}
      </a>
    </div>
  );
}
