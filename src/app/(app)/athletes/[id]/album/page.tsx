import Link from 'next/link';
import { AlbumView } from '@/features/album';
import { messages } from '@/lib/messages.pt-BR';

export default async function AlbumPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <div className="space-y-4">
      <p><Link href={`/athletes/${id}`} className="inline-flex min-h-11 items-center underline focus-visible:outline-2 focus-visible:outline-offset-2">{messages.album.back}</Link></p>
      <h1 className="text-2xl font-semibold">{messages.album.title}</h1>
      <AlbumView key={id} athleteId={id} />
    </div>
  );
}
