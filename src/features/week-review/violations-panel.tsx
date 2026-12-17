'use client';
import { messages } from '@/lib/messages.pt-BR';
import { btnClass } from '@/features/shared';
import type { Violation } from './types';

const m = messages.weekReview;

/** Onde a violação aparece: dia e exercício, quando a API os manda. */
export function Where({ v }: { v: Violation }) {
  return (
    <p className="text-sm">
      {v.dayIndex === null ? m.whereWeek : m.whereDay(v.dayIndex)}
      {v.exerciseName && <> · {m.exerciseLine(v.exerciseName)}</>}
    </p>
  );
}

/**
 * Erros do motor, como a API devolve. Não existe caixa nem botão que dispense um erro.
 * A saída (`suggestion`) é o texto da API; a tela não cria texto nem diz nada sobre lesão por conta própria.
 */
export function ViolationsPanel({ errors, stale, canGo, onGo }: { errors: Violation[]; stale: boolean; canGo: (v: Violation) => boolean; onGo: (v: Violation) => void }) {
  return (
    <section aria-labelledby="violations-title" className="space-y-2 rounded border-2 border-red-800 p-3">
      <h2 id="violations-title" className="font-semibold text-red-900"><span aria-hidden="true">✖ </span>{m.violationsTitle(errors.length)}</h2>
      {stale && <p role="status" className="text-sm">{m.validationStale}</p>}
      {errors.length === 0 ? <p className="text-sm">{m.violationsNone}</p> : (
        <>
          <p className="text-sm">{m.violationsHelp}</p>
          <ul className="space-y-3">
            {errors.map((v, i) => (
              <li key={`${v.rule}-${v.itemId ?? v.dayIndex ?? 'w'}-${i}`} className="space-y-1 border-t border-gray-300 pt-2">
                <p className="font-medium">{m.ruleLine(v.rule, v.title)}</p>
                <Where v={v} />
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
