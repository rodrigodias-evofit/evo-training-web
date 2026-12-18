import { CohortDetail } from '@/features/wods';
import { canEditCohorts } from '../can-edit';

export default async function CohortPage({ params }: { params: Promise<{ cohortId: string }> }) {
  const { cohortId } = await params;
  return <CohortDetail key={cohortId} id={cohortId} canEdit={await canEditCohorts()} />;
}
