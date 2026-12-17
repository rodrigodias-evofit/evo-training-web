import { apiServer } from '@/api/server';
import { AthleteProfile } from '@/features/athlete-profile';

/** `isCoach` só ajusta a tela. Se não der para ler o papel, a tela deixa a API decidir (ela recusa o que não vale). */
export default async function AthleteProfilePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  let isCoach = true;
  try {
    const me = (await (await apiServer()).GET('/v1/me')).data;
    if (me) isCoach = me.roles.coach === true;
  } catch {
    isCoach = true;
  }
  return <AthleteProfile key={id} athleteId={id} isCoach={isCoach} />;
}
