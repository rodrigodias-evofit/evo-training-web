import type { ReactNode } from 'react';
import { messages } from '@/lib/messages.pt-BR';

export default function AppLayout({ children }: { children: ReactNode }) {
  return (
    <div className="mx-auto w-full max-w-5xl p-4">
      <header className="flex flex-wrap items-center gap-3 border-b border-gray-300 pb-3">
        <span className="text-lg font-semibold">{messages.app.name}</span>
        <nav aria-label={messages.nav.main} />
      </header>
      <main id="conteudo" className="py-6">{children}</main>
    </div>
  );
}
