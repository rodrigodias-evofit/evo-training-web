'use client';
import { clearLocalDrafts } from '@/lib/local-drafts';
import { messages } from '@/lib/messages.pt-BR';
import { logoutAction } from './logout-action';

/** `data-leaves` avisa a tela com alterações não salvas, que pergunta antes. Rascunho guardado na aba sai junto com a conta. */
export function LogoutButton() {
  return (
    <form action={logoutAction} data-leaves="logout" onSubmit={clearLocalDrafts}>
      <button type="submit" className="min-h-11 min-w-11 rounded border border-gray-500 px-4 py-2 focus-visible:outline-2 focus-visible:outline-offset-2">
        {messages.nav.logout}
      </button>
    </form>
  );
}
