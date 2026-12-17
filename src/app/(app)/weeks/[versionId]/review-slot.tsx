'use client';
import { messages } from '@/lib/messages.pt-BR';

/**
 * Ponto de encaixe da revisão (HIST-ET-014): a 014 troca este componente por `ReviewShell` na linha de `page.tsx`.
 * Este é provisório e só ocupa o espaço.
 */
export function ReviewSlot({ versionId }: { versionId: string }) {
  return (
    <section aria-label={messages.weekRequest.page.reviewSlotTitle} data-version={versionId} className="rounded border border-dashed border-gray-500 p-4">
      <p>{messages.weekRequest.page.reviewSlotText}</p>
    </section>
  );
}
