import { Brand } from '@/components/brand';
import Link from 'next/link';
import { loadNotice, NoticeUnavailable, PrivacyNotice } from '@/features/privacy-notice';
import { messages } from '@/lib/messages.pt-BR';

/** Aviso de privacidade público (LGPD): abre sem login, a partir do login e do menu de todos os papéis. */
export default async function PrivacyNoticePage() {
  const notice = await loadNotice();
  return (
    <main id="conteudo" className="gg-public gg-card max-w-2xl">
      <Brand />
      {notice ? <PrivacyNotice notice={notice} /> : <NoticeUnavailable />}
      <p className="mt-6 text-sm"><Link href="/" className="inline-flex min-h-11 min-w-11 items-center">{messages.privacyNotice.home}</Link></p>
    </main>
  );
}
