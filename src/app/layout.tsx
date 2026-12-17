import type { Metadata, Viewport } from 'next';
import { connection } from 'next/server';
import type { ReactNode } from 'react';
import './globals.css';
import { messages } from '@/lib/messages.pt-BR';

export const metadata: Metadata = { title: messages.app.name };
export const viewport: Viewport = { width: 'device-width', initialScale: 1 };

export default async function RootLayout({ children }: { children: ReactNode }) {
  await connection(); // renderiza por requisição: o nonce da CSP muda a cada resposta
  return (
    <html lang="pt-BR">
      <body className="min-h-screen bg-white text-gray-900">
        <a href="#conteudo" className="skip-link">{messages.nav.skip}</a>
        {children}
      </body>
    </html>
  );
}
