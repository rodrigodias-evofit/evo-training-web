import { AthleteList } from '@/features/athletes';
import { messages } from '@/lib/messages.pt-BR';

export default function AthletesPage() {
  return (
    <>
      <h1 className="mb-4 text-2xl font-semibold">{messages.athletes.title}</h1>
      <AthleteList />
    </>
  );
}
