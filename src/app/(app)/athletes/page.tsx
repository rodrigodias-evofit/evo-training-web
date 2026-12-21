import { AthleteList } from '@/features/athletes';
import { messages } from '@/lib/messages.pt-BR';

import { currentUser } from '../current-user';

export default async function AthletesPage() {
  const isCoach = (await currentUser())?.data?.roles.coach === true;
  return (
    <>
      <h1 className="mb-4">{messages.athletes.title}</h1>
      <AthleteList canPlan={isCoach} />
    </>
  );
}
