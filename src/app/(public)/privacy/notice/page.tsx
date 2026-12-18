import Link from 'next/link';
import { loadNotice, NoticeUnavailable, PrivacyNotice } from '@/features/privacy-notice';
import { messages } from '@/lib/messages.pt-BR';

/** Aviso de privacidade público (LGPD): abre sem login, a partir do login e do menu de todos os papéis. */
export default async function PrivacyNoticePage() {
  const notice = await loadNotice();
  return (
    <main id="conteudo" className="mx-auto w-full max-w-2xl p-4 sm:p-6">
      {notice ? <PrivacyNotice notice={notice} /> : <NoticeUnavailable />}
      <p className="mt-6 text-sm"><Link href="/" className="inline-flex min-h-11 min-w-11 items-center underline focus-visible:outline-2 focus-visible:outline-offset-2">{messages.privacyNotice.home}</Link></p>
    </main>
  );
}
