import { redirect } from 'next/navigation';

/** A revisão mora na página da semana. Este endereço continua valendo e leva para lá. */
export default async function WeekReviewPage({ params }: { params: Promise<{ versionId: string }> }) {
  const { versionId } = await params;
  redirect(`/weeks/${versionId}`);
}
