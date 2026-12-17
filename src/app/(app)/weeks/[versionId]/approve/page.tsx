import { ApproveDialog } from '@/features/week-approval';
import { readIsCoach } from '../../is-coach';

export default async function ApproveWeekPage({ params }: { params: Promise<{ versionId: string }> }) {
  const { versionId } = await params;
  return <ApproveDialog key={versionId} versionId={versionId} isCoach={await readIsCoach()} />;
}
