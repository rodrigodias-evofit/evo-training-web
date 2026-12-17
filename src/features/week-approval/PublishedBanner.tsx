import { formatDate, formatTime } from '@/lib/format';
import { messages } from '@/lib/messages.pt-BR';

const m = messages.weekApproval.banner;

/** "Publicada por {nome} em {data e hora}" e o resumo de mudanças em texto simples. Não tem editor. */
export function PublishedBanner({ approvedByName, publishedAt, changeSummary, deliveredAt }: {
  approvedByName: string | null; publishedAt: string | null; changeSummary: string | null; deliveredAt?: string | null;
}) {
  const when = publishedAt ? `${formatDate(publishedAt)} às ${formatTime(publishedAt)}` : '';
  return (
    <section aria-label={m.summary} className="space-y-2 rounded border border-gray-500 p-4">
      <p className="break-words font-semibold">{approvedByName ? m.by(approvedByName, when) : m.byUnknown(when)}</p>
      {changeSummary && (
        <>
          <h2 className="text-sm font-semibold">{m.summary}</h2>
          <p className="whitespace-pre-line break-words">{changeSummary}</p>
        </>
      )}
      {deliveredAt === null && <p className="text-sm">{m.deliveryPending}</p>}
    </section>
  );
}
