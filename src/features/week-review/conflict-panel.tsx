'use client';
import { useState } from 'react';
import { btnClass, primaryClass } from '@/features/shared';
import { messages } from '@/lib/messages.pt-BR';
import type { DayChange } from './draft';

const m = messages.weekReview;

/**
 * Conflito de revisão: outra tela gravou antes. Nada foi gravado e o texto da pessoa continua no rascunho.
 * Ela vê o que mudou do outro lado e escolhe: manter o texto sobre a versão atual, ou usar a versão do outro lado.
 */
export function ConflictPanel({ changes, theirState, canKeep, myText, onKeep, onTheirs }: {
  changes: DayChange[]; theirState: string; canKeep: boolean; myText: string; onKeep: () => void; onTheirs: () => void;
}) {
  const [asking, setAsking] = useState(false);
  return (
    <section role="alert" aria-labelledby="conflict-title" className="space-y-3 rounded border-2 border-red-800 p-3">
      <h2 id="conflict-title" className="font-semibold text-red-900"><span aria-hidden="true">✖ </span>{m.conflictTitle}</h2>
      <p className="text-sm">{m.conflictHelp}</p>
      {theirState !== 'draft' && theirState !== 'in_review' && <p className="text-sm font-medium">{m.conflictState(m.state[theirState] ?? theirState)}</p>}
      {changes.length === 0 ? <p className="text-sm">{m.conflictNoDiff}</p> : (
        <ul className="space-y-2">
          {changes.map((c) => (
            <li key={c.dayIndex} className="space-y-1 text-sm">
              <p className="font-medium">{m.conflictDay(c.dayIndex)}</p>
              {c.before.length > 0 && <div><p>{m.conflictBefore}</p><ul className="list-disc pl-5">{c.before.map((l, i) => <li key={`b${i}`}>{l}</li>)}</ul></div>}
              {c.after.length > 0 && <div><p>{m.conflictAfter}</p><ul className="list-disc pl-5">{c.after.map((l, i) => <li key={`a${i}`}>{l}</li>)}</ul></div>}
            </li>
          ))}
        </ul>
      )}
      <details>
        <summary className="min-h-11 cursor-pointer py-2 font-medium focus-visible:outline-2 focus-visible:outline-offset-2">{m.conflictCopy}</summary>
        <label htmlFor="conflict-text" className="block text-sm font-medium">{m.conflictCopyLabel}</label>
        <textarea id="conflict-text" readOnly rows={8} value={myText} className="mt-1 block w-full rounded border border-gray-500 p-2 text-sm" />
      </details>
      {asking ? (
        <div role="alertdialog" aria-label={m.conflictTheirsAsk} className="space-y-2 rounded border border-gray-500 p-3">
          <p className="font-medium">{m.conflictTheirsAsk}</p>
          <div className="flex flex-wrap gap-2">
            <button type="button" className={btnClass} onClick={onTheirs}>{m.conflictTheirsYes}</button>
            <button type="button" autoFocus className={primaryClass} onClick={() => setAsking(false)}>{m.conflictTheirsNo}</button>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap gap-2">
          {canKeep && <button type="button" className={primaryClass} onClick={onKeep}>{m.conflictKeep}</button>}
          <button type="button" className={btnClass} onClick={() => setAsking(true)}>{m.conflictTheirs}</button>
        </div>
      )}
    </section>
  );
}
