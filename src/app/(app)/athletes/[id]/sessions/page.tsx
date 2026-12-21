import Link from 'next/link';
import { currentUser } from '../../../current-user';
import { WorkoutActions } from '../workout-actions';
import { SessionList } from '@/features/sessions';
import { messages } from '@/lib/messages.pt-BR';

export default async function SessionsPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const isCoach = (await currentUser())?.data?.roles.coach === true;
  return (
    <div className="space-y-4">
      <p><Link href={`/athletes/${id}`} className="inline-flex min-h-11 items-center">{messages.sessions.back}</Link></p>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1>{messages.sessions.title}</h1>
        {isCoach && <WorkoutActions athleteId={id} />}
      </div>
      <p className="text-sm">{messages.sessions.historyHelp}</p>
      <SessionList key={id} athleteId={id} />
    </div>
  );
}
