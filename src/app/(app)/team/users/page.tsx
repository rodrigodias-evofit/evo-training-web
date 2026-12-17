import { TeamUsers } from '@/features/team';
import { messages } from '@/lib/messages.pt-BR';

export default function TeamUsersPage() {
  return (
    <>
      <h2 className="mb-4 text-xl font-semibold">{messages.users.title}</h2>
      <TeamUsers />
    </>
  );
}
