import { InviteScreen } from '@/features/team';
import { acceptInviteAction, inspectInviteAction } from './actions';

export function InvitePageContent() {
  return (
    <main id="conteudo" className="mx-auto w-full max-w-md p-4 sm:p-6">
      <InviteScreen inspect={inspectInviteAction} accept={acceptInviteAction} />
    </main>
  );
}
