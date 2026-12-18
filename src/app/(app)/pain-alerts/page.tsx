import { PainAlertQueue } from '@/features/sessions';
import { messages } from '@/lib/messages.pt-BR';

export default function PainAlertsPage() {
  return (
    <>
      <h1 className="mb-4">{messages.painAlerts.title}</h1>
      <PainAlertQueue />
    </>
  );
}
