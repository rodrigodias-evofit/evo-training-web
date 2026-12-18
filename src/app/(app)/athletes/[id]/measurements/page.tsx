import Link from 'next/link';
import { MeasurementsView } from '@/features/measurements';
import { messages } from '@/lib/messages.pt-BR';

export default async function MeasurementsPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <div className="min-w-0 space-y-4">
      <p><Link href={`/athletes/${id}`} className="inline-flex min-h-11 items-center underline focus-visible:outline-2 focus-visible:outline-offset-2">{messages.measurements.back}</Link></p>
      <h1 className="text-2xl font-semibold">{messages.measurements.title}</h1>
      <MeasurementsView key={id} athleteId={id} />
    </div>
  );
}
