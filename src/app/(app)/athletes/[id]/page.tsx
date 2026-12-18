import Link from 'next/link';
import { apiServer } from '@/api/server';
import { AthleteHeader } from '@/features/athletes';
import { WeekList } from '@/features/week-request'; // HIST-ET-013
import { messages } from '@/lib/messages.pt-BR';
import { ConsentsSection } from './consents';

export default async function AthletePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  let isAdmin = false;
  let isCoach = false; // HIST-ET-013: só o treinador vê as semanas
  try {
    const roles = (await (await apiServer()).GET('/v1/me')).data?.roles;
    isAdmin = roles?.admin === true; // só mostra o seletor; a API recusa quem não é administrador
    isCoach = roles?.coach === true;
  } catch {
    isAdmin = false;
  }
  return (
    <div className="space-y-4">
      <p><Link href={`/athletes/${id}/sessions`} className="inline-flex min-h-11 items-center underline focus-visible:outline-2 focus-visible:outline-offset-2">{messages.sessions.title}</Link></p> {/* sessions (HIST-ET-018) */}
      <p><Link href={`/athletes/${id}/profile`} className="inline-flex min-h-11 min-w-11 items-center underline focus-visible:outline-2 focus-visible:outline-offset-2">{messages.profile.link}</Link></p>
      {isCoach && <p><Link href={`/athletes/${id}/meals`} className="inline-flex min-h-11 items-center underline focus-visible:outline-2 focus-visible:outline-offset-2">{messages.meals.link}</Link></p>} {/* meals (HIST-ET-023) */}
      {isCoach && <p><Link href={`/athletes/${id}/album`} className="inline-flex min-h-11 items-center underline focus-visible:outline-2 focus-visible:outline-offset-2">{messages.album.link}</Link></p>} {/* album (HIST-ET-026) */}
      {isCoach && <p><Link href={`/athletes/${id}/measurements`} className="inline-flex min-h-11 items-center underline focus-visible:outline-2 focus-visible:outline-offset-2">{messages.measurements.link}</Link></p>} {/* measurements (HIST-ET-025) */}
      <AthleteHeader key={id} athleteId={id} isAdmin={isAdmin} consentsSection={ConsentsSection} />
      {isCoach && <WeekList key={`weeks-${id}`} athleteId={id} />}
    </div>
  );
}
