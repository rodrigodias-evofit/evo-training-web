import { AiUsageView } from '@/features/ai-usage';
import { messages } from '@/lib/messages.pt-BR';

/** Uso de IA do mês (rota 24). O layout de /team já recusa quem não é administrador; a tela também trata o 403 da API. */
export default function TeamAiPage() {
  return (
    <>
      <h2 className="mb-4 text-xl font-semibold">{messages.aiUsage.title}</h2>
      <AiUsageView />
    </>
  );
}
