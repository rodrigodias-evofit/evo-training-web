import type { Metadata, Viewport } from 'next';
import localFont from 'next/font/local';
import { connection } from 'next/server';
import type { ReactNode } from 'react';
import './globals.css';
import { messages } from '@/lib/messages.pt-BR';

const archivo = localFont({
  src: '../../node_modules/@fontsource-variable/archivo/files/archivo-latin-wght-normal.woff2',
  variable: '--font-archivo', weight: '100 900', display: 'swap',
});
const inter = localFont({
  src: '../../node_modules/@fontsource-variable/inter/files/inter-latin-wght-normal.woff2',
  variable: '--font-inter', weight: '100 900', display: 'swap',
});

export const metadata: Metadata = { title: messages.app.name };
export const viewport: Viewport = { width: 'device-width', initialScale: 1 };

export default async function RootLayout({ children }: { children: ReactNode }) {
  await connection(); // renderiza por requisição: o nonce da CSP muda a cada resposta
  return (
    <html lang="pt-BR" className={`${archivo.variable} ${inter.variable}`}>
      <body className="min-h-screen">
        <a href="#conteudo" className="skip-link">{messages.nav.skip}</a>
        {children}
      </body>
    </html>
  );
}
