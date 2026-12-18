import { CohortList } from '@/features/wods';
import { messages } from '@/lib/messages.pt-BR';
import { canEditCohorts } from './can-edit';

export default async function CohortsPage() {
  return (
    <>
      <h1 className="mb-4 text-2xl font-semibold">{messages.cohorts.title}</h1>
      <CohortList canEdit={await canEditCohorts()} />
    </>
  );
}
