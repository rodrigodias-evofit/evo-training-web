import { messages } from '@/lib/messages.pt-BR';
import type { Exercise } from './types';

const m = messages.catalog;
const tag = 'inline-block rounded border border-gray-500 px-2 py-0.5 text-xs font-medium';

/** Etiquetas "Plataforma" ou "Equipe" e, se for o caso, "Arquivado". */
export function ScopeTags({ exercise }: { exercise: Pick<Exercise, 'scope' | 'archived'> }) {
  return (
    <span className="flex flex-wrap gap-1">
      <span className={tag}>{m.scope[exercise.scope]}</span>
      {exercise.archived && <span className={tag}>{m.archived}</span>}
    </span>
  );
}
