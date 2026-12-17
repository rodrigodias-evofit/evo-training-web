'use client';
import { useState } from 'react';
import { messages } from '@/lib/messages.pt-BR';
import { btnClass, primaryClass } from '@/features/shared';
import { changeValue } from './category';
import type { Found } from './draft';
import type { Decision } from './types';

const m = messages.weekReview;
type Kind = Decision['decision'];

/** Botões "Confirmar" e "Reverter" de um item. A decisão vai para a rota 54. */
export function DecisionButtons({ name, itemId, disabled, onDecide }: { name: string; itemId: string; disabled: boolean; onDecide: (d: Decision[]) => void }) {
  return (
    <span className="flex flex-wrap gap-2">
      <button type="button" id={`item-${itemId}-confirm`} disabled={disabled} className={primaryClass} aria-label={m.confirmFor(name)} onClick={() => onDecide([{ itemId, decision: 'confirm' }])}>{m.confirm}</button>
      <button type="button" disabled={disabled} className={btnClass} aria-label={m.revertFor(name)} onClick={() => onDecide([{ itemId, decision: 'revert' }])}>{m.revert}</button>
    </span>
  );
}

/** Mudanças pendentes da IA e as decisões em lote, com a quantidade à vista. A mudança só some por decisão ou por edição do valor. */
export function PendingChanges({ pending, locked, lockedReason, busy, onDecide, onGo }: {
  pending: Found[]; locked: boolean; lockedReason: string | null; busy: boolean; onDecide: (d: Decision[]) => void; onGo: (itemKey: string) => void;
}) {
  const [ask, setAsk] = useState<Kind | null>(null);
  const n = pending.length;
  const run = (kind: Kind) => { setAsk(null); onDecide(pending.filter((f) => f.item.id).map((f) => ({ itemId: f.item.id!, decision: kind }))); };
  return (
    <section aria-labelledby="pending-title" className="space-y-2 rounded border-2 border-blue-800 p-3">
      <h2 id="pending-title" className="font-semibold text-blue-900"><span aria-hidden="true">⇄ </span>{m.pendingTitle(n)}</h2>
      {n === 0 ? <p className="text-sm">{m.pendingNone}</p> : (
        <>
          <p className="text-sm">{m.pendingHelp}</p>
          {lockedReason && <p role="status" className="text-sm font-medium">{lockedReason}</p>}
          <ul className="space-y-1">
            {pending.map((f) => (
              <li key={f.item.key} className="flex flex-wrap items-center gap-2 text-sm">
                <span>{m.pendingDay(f.day.dayIndex)} · {f.item.exerciseName}: {m.changeLine(changeValue(f.item.change!.field, f.item.change!.from), changeValue(f.item.change!.field, f.item.change!.to))}</span>
                <button type="button" className="min-h-11 min-w-11 rounded px-2 underline focus-visible:outline-2" onClick={() => onGo(f.item.key)} aria-label={m.goToChange(f.item.exerciseName)}>{m.goToItem}</button>
              </li>
            ))}
          </ul>
          {ask === null ? (
            <div className="flex flex-wrap gap-2">
              <button type="button" disabled={locked || busy} className={primaryClass} onClick={() => setAsk('confirm')}>{m.confirmAll(n)}</button>
              <button type="button" disabled={locked || busy} className={btnClass} onClick={() => setAsk('revert')}>{m.revertAll(n)}</button>
            </div>
          ) : (
            <div role="alertdialog" aria-label={ask === 'confirm' ? m.confirmAsk(n) : m.revertAsk(n)} className="space-y-2 rounded border border-gray-500 p-3">
              <p className="font-medium">{ask === 'confirm' ? m.confirmAsk(n) : m.revertAsk(n)}</p>
              <div className="flex flex-wrap gap-2">
                <button type="button" autoFocus className={primaryClass} onClick={() => run(ask)}>{m.askYes}</button>
                <button type="button" className={btnClass} onClick={() => setAsk(null)}>{m.askNo}</button>
              </div>
            </div>
          )}
        </>
      )}
    </section>
  );
}
