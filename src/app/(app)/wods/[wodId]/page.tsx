import { WodScreen } from '@/features/wods';

export default async function WodPage({ params }: { params: Promise<{ wodId: string }> }) {
  const { wodId } = await params;
  return <WodScreen key={wodId} id={wodId} />;
}
