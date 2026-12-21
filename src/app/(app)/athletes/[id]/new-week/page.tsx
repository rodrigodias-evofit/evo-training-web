import { apiServer } from '@/api/server';
import { NewWeekForm } from '@/features/week-request';

export default async function NewWeekPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const athlete = await (await apiServer()).GET('/v1/athletes/{athleteId}', {
    params: { path: { athleteId: id } },
  }).catch(() => undefined);
  return <NewWeekForm key={id} athleteId={id} athleteName={athlete?.data?.name} />;
}
