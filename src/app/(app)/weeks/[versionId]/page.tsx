import { WeekVersionScreen } from '@/features/week-request';
import { readIsCoach } from '../is-coach';
import { ReviewSlot } from './review-slot'; // a HIST-ET-014 troca esta linha e o `review` abaixo por `ReviewShell`

export default async function WeekVersionPage({ params }: { params: Promise<{ versionId: string }> }) {
  const { versionId } = await params;
  return <WeekVersionScreen key={versionId} versionId={versionId} isCoach={await readIsCoach()} review={ReviewSlot} />;
}
