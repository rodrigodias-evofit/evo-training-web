'use client';
import { useState } from 'react';
import { messages } from '@/lib/messages.pt-BR';
import { btnClass } from '@/features/shared';
import type { Violation } from './types';
import { Where } from './violations-panel';

const m = messages.weekReview;

/** Avisos do motor. Cada um tem a caixa "Li e confirmo" (estado desta tela; a aprovação envia as regras marcadas). */
export function WarningsPanel({ warnings, stale, canGo, onGo }: { warnings: Violation[]; stale: boolean; canGo: (v: Violation) => boolean; onGo: (v: Violation) => void }) {
  const [acked, setAcked] = useState<ReadonlySet<string>>(new Set());
  const toggle = (rule: string) => setAcked((s) => { const n = new Set(s); if (n.has(rule)) n.delete(rule); else n.add(rule); return n; });
  return (
    <section aria-labelledby="warnings-title" className="space-y-2 rounded border-2 border-amber-800 p-3">
      <h2 id="warnings-title" className="font-semibold text-amber-900"><span aria-hidden="true">▲ </span>{m.warningsTitle(warnings.length)}</h2>
      {stale && <p role="status" className="text-sm">{m.validationStale}</p>}
      {warnings.length === 0 ? <p className="text-sm">{m.warningsNone}</p> : (
        <ul className="space-y-3">
          {warnings.map((v, i) => (
            <li key={`${v.rule}-${v.itemId ?? v.dayIndex ?? 'w'}-${i}`} className="space-y-1 border-t border-gray-300 pt-2">
              <p className="font-medium">{m.ruleLine(v.rule, v.title)}</p>
              <Where v={v} />
              {v.suggestion && <p className="text-sm">{v.suggestion}</p>}
              <label className="flex min-h-11 items-center gap-2 text-sm">
                <input type="checkbox" className="size-6" checked={acked.has(v.rule)} onChange={() => toggle(v.rule)} aria-label={m.warningAckFor(v.rule)} />
                {m.warningAck}
              </label>
              {v.itemId && canGo(v) && <button type="button" className={btnClass} aria-label={m.goToItemFor(v.rule, v.exerciseName)} onClick={() => onGo(v)}>{m.goToItem}</button>}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
