import type { Metadata } from 'next';
import { InvitePageContent } from './page-content';

export const metadata: Metadata = { title: 'Convite', referrer: 'no-referrer', robots: { index: false, follow: false } };

/** Endereço sem código: é onde a página fica depois de tirar o código da barra de endereço. */
export default function InvitePage() {
  return <InvitePageContent />;
}
