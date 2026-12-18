'use client';
import { LogOut } from 'lucide-react';
import { clearLocalDrafts } from '@/lib/local-drafts';
import { messages } from '@/lib/messages.pt-BR';
import { logoutAction } from './logout-action';

/** `data-leaves` avisa a tela com alterações não salvas, que pergunta antes. Rascunho guardado na aba sai junto com a conta. */
export function LogoutButton() {
  return (
    <form action={logoutAction} data-leaves="logout" onSubmit={clearLocalDrafts}>
      <button type="submit" className="gg-secondary w-full">
        <LogOut size={18} aria-hidden />{messages.nav.logout}
      </button>
    </form>
  );
}
