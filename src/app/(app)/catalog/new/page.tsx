import { NewExercise, parseFilters } from '@/features/catalog';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function NewExercisePage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const copy = typeof sp.copy === 'string' && UUID.test(sp.copy) ? sp.copy : null;
  return <NewExercise key={copy ?? 'new'} copyId={copy} filters={parseFilters(sp)} />;
}
