import { NewWeekForm } from '@/features/week-request';

export default async function NewWeekPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <NewWeekForm key={id} athleteId={id} />;
}
