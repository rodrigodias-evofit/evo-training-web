import { ReviewShell } from '@/features/week-review';
import { WeekVersionScreen } from '@/features/week-request';
import { readIsCoach } from '../is-coach';

export default async function WeekVersionPage({ params }: { params: Promise<{ versionId: string }> }) {
  const { versionId } = await params;
  return <WeekVersionScreen key={versionId} versionId={versionId} isCoach={await readIsCoach()} review={ReviewShell} />;
}
