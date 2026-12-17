import { TermsScreen } from '@/features/auth';
import { messages } from '@/lib/messages.pt-BR';

export default function TermsPage() {
  return (
    <>
      <h1 className="mb-4 text-2xl font-semibold">{messages.terms.title}</h1>
      <TermsScreen />
    </>
  );
}
