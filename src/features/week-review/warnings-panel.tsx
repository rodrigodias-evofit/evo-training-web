'use client';
import { messages } from '@/lib/messages.pt-BR';
import { btnClass } from '@/features/shared';
import type { Violation } from './types';
import { Where } from './violations-panel';

const m = messages.weekReview;

/** Avisos do motor. A caixa "Li e confirmo" fica só na tela de aprovação, que é quem envia a confirmação (L-108). */
export function WarningsPanel({ warnings, stale, canGo, onGo }: { warnings: Violation[]; stale: boolean; canGo: (v: Violation) => boolean; onGo: (v: Violation) => void }) {
  return (
    <section aria-labelledby="warnings-title" className="space-y-2 gg-warning p-3">
      <h2 id="warnings-title" tabIndex={-1}><span aria-hidden="true">▲ </span>{m.warningsTitle(warnings.length)}</h2>
      {stale && <p role="status" className="text-sm">{m.validationStale}</p>}
      {warnings.length === 0 ? <p className="text-sm">{m.warningsNone}</p> : (
        <>
        <p className="text-sm">{m.warningsHelp}</p>
        <ul className="space-y-3">
          {warnings.map((v, i) => (
            <li key={`${v.rule}-${v.itemId ?? v.dayIndex ?? 'w'}-${i}`} className="space-y-1 border-t border-gg-line pt-2">
              <p className="font-medium">{m.ruleLine(v.rule, v.title)}</p>
              <Where v={v} />
              {v.rule === 'W01' && v.detail.reason === 'kind_changed' && <p className="text-sm">{m.loadKindChanged}</p>}
              {v.suggestion && <p className="text-sm">{v.suggestion}</p>}
              {v.itemId && canGo(v) && <button type="button" className={btnClass} aria-label={m.goToItemFor(v.rule, v.exerciseName)} onClick={() => onGo(v)}>{m.goToItem}</button>}
            </li>
          ))}
        </ul>
        </>
      )}
    </section>
  );
}
