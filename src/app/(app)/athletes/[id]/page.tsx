import { apiServer } from '@/api/server';
import { AthleteHeader } from '@/features/athletes';
import { ConsentsSection } from './consents';

export default async function AthletePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  let isAdmin = false;
  try {
    isAdmin = (await (await apiServer()).GET('/v1/me')).data?.roles.admin === true; // só mostra o seletor; a API recusa quem não é administrador
  } catch {
    isAdmin = false;
  }
  return <AthleteHeader key={id} athleteId={id} isAdmin={isAdmin} consentsSection={ConsentsSection} />;
}
