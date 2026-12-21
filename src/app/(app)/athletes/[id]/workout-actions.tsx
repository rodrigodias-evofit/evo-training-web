import { Plus } from 'lucide-react';
import Link from 'next/link';
import { messages } from '@/lib/messages.pt-BR';

export function WorkoutActions({ athleteId }: { athleteId: string }) {
  return (
    <div className="flex flex-wrap items-center gap-3">
      <Link className="gg-primary" href={`/athletes/${athleteId}/new-week`}>
        <Plus size={18} aria-hidden />{messages.weekRequest.createWorkout}
      </Link>
      <Link className="gg-secondary" href={`/athletes/${athleteId}#weeks-title`}>{messages.weekRequest.viewWeeks}</Link>
    </div>
  );
}
