import { Brand } from '@/components/brand';
import type { Metadata } from 'next';
import { ResetScreen } from '@/features/team';
import { confirmResetAction, requestResetAction } from './actions';

// `?token=` vem no endereço. Sem Referer e sem cópia em cache.
export const metadata: Metadata = { title: 'Redefinir senha', referrer: 'no-referrer', robots: { index: false, follow: false } };

export default function ResetPage() {
  return (
    <main id="conteudo" className="gg-public gg-card max-w-md">
      <Brand />
      <ResetScreen request={requestResetAction} confirm={confirmResetAction} />
    </main>
  );
}
