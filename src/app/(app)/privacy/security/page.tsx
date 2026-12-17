import { Devices } from '@/features/security';
import { messages } from '@/lib/messages.pt-BR';

export default function SecurityPage() {
  return (
    <>
      <h1 className="mb-1 text-2xl font-semibold">{messages.security.title}</h1>
      <p className="mb-4 text-sm">{messages.security.intro}</p>
      <Devices />
    </>
  );
}
