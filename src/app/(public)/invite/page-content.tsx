import { Brand } from '@/components/brand';
import { InviteScreen } from '@/features/team';
import { acceptInviteAction, inspectInviteAction } from './actions';

export function InvitePageContent() {
  return (
    <main id="conteudo" className="gg-public gg-card max-w-md">
      <Brand />
      <InviteScreen inspect={inspectInviteAction} accept={acceptInviteAction} />
    </main>
  );
}
