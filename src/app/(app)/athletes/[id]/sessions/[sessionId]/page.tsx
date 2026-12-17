import { SessionDetail } from '@/features/sessions';

export default async function SessionDetailPage({ params }: { params: Promise<{ id: string; sessionId: string }> }) {
  const { id, sessionId } = await params;
  return <SessionDetail key={sessionId} athleteId={id} sessionId={sessionId} />;
}
