import { ReviewShell } from '@/features/week-review';

export default async function WeekReviewPage({ params }: { params: Promise<{ versionId: string }> }) {
  const { versionId } = await params;
  return <ReviewShell key={versionId} versionId={versionId} />;
}
