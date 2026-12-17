import { messages } from '@/lib/messages.pt-BR';
import { logoutAction } from './logout-action';

export function LogoutButton() {
  return (
    <form action={logoutAction}>
      <button type="submit" className="min-h-11 min-w-11 rounded border border-gray-500 px-4 py-2 focus-visible:outline-2 focus-visible:outline-offset-2">
        {messages.nav.logout}
      </button>
    </form>
  );
}
