import Link from 'next/link';
import { apiServer } from '@/api/server';
import { AthleteHeader } from '@/features/athletes';
import { messages } from '@/lib/messages.pt-BR';
import { ConsentsSection } from './consents';

export default async function AthletePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  let isAdmin = false;
  try {
    isAdmin = (await (await apiServer()).GET('/v1/me')).data?.roles.admin === true; // só mostra o seletor; a API recusa quem não é administrador
  } catch {
    isAdmin = false;
  }
  return (
    <div className="space-y-4">
      <p><Link href={`/athletes/${id}/sessions`} className="inline-flex min-h-11 items-center underline focus-visible:outline-2 focus-visible:outline-offset-2">{messages.sessions.title}</Link></p> {/* sessions (HIST-ET-018) */}
      <p><Link href={`/athletes/${id}/profile`} className="inline-flex min-h-11 items-center underline focus-visible:outline-2 focus-visible:outline-offset-2">{messages.profile.link}</Link></p>
      <AthleteHeader key={id} athleteId={id} isAdmin={isAdmin} consentsSection={ConsentsSection} />
    </div>
  );
}
