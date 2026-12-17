import { StateEmpty } from '@/components/states';
import { messages } from '@/lib/messages.pt-BR';

export default function AthletesPage() {
  return (
    <>
      <h1 className="text-2xl font-semibold">{messages.athletes.title}</h1>
      <StateEmpty title={messages.state.empty} />
    </>
  );
}
