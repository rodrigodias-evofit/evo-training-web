import { TeamInvites } from '@/features/team';
import { messages } from '@/lib/messages.pt-BR';

export default function TeamInvitesPage() {
  return (
    <>
      <h2 className="mb-4 text-xl font-semibold">{messages.invites.title}</h2>
      <TeamInvites />
    </>
  );
}
