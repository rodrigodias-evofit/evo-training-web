import { WodList } from '@/features/wods';
import { messages } from '@/lib/messages.pt-BR';

export default function WodsPage() {
  return (
    <>
      <h1 className="mb-4 text-2xl font-semibold">{messages.wods.title}</h1>
      <WodList />
    </>
  );
}
