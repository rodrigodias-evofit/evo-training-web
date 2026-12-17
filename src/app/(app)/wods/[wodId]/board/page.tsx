import { BoardView } from '@/features/wods';

export default async function WodBoardPage({ params }: { params: Promise<{ wodId: string }> }) {
  const { wodId } = await params;
  return <BoardView key={wodId} wodId={wodId} />;
}
