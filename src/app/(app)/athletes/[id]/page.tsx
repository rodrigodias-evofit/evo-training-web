import { Camera, ChartColumn, ClipboardList, NotebookText, Utensils } from 'lucide-react';
import Link from 'next/link';
import { currentUser } from '../../current-user';
import { WorkoutActions } from './workout-actions';
import { AthleteHeader } from '@/features/athletes';
import { WeekList } from '@/features/week-request'; // HIST-ET-013
import { messages } from '@/lib/messages.pt-BR';
import { ConsentsSection } from './consents';

export default async function AthletePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const roles = (await currentUser())?.data?.roles;
  const isAdmin = roles?.admin === true;
  const isCoach = roles?.coach === true;
  return (
    <div className="space-y-4">
      {isCoach && <WorkoutActions athleteId={id} />}
      <div className="gg-shortcuts">
        <Link href={`/athletes/${id}/sessions`}><ClipboardList size={18} aria-hidden />{messages.sessions.title}</Link>
        <Link href={`/athletes/${id}/profile`}><NotebookText size={18} aria-hidden />{messages.profile.link}</Link>
        {isCoach && <Link href={`/athletes/${id}/meals`}><Utensils size={18} aria-hidden />{messages.meals.link}</Link>}
        {isCoach && <Link href={`/athletes/${id}/album`}><Camera size={18} aria-hidden />{messages.album.link}</Link>}
        {isCoach && <Link href={`/athletes/${id}/measurements`}><ChartColumn size={18} aria-hidden />{messages.measurements.link}</Link>}
      </div>
      <AthleteHeader key={id} athleteId={id} isAdmin={isAdmin} consentsSection={ConsentsSection} />
      {isCoach && <WeekList key={`weeks-${id}`} athleteId={id} />}
    </div>
  );
}
