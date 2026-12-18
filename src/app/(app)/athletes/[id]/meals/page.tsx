import Link from 'next/link';
import { MealsView } from '@/features/meals';
import { messages } from '@/lib/messages.pt-BR';

export default async function MealsPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <div className="space-y-4">
      <p><Link href={`/athletes/${id}`} className="inline-flex min-h-11 items-center">{messages.meals.back}</Link></p>
      <h1>{messages.meals.title}</h1>
      <MealsView key={id} athleteId={id} />
    </div>
  );
}
