'use client';
import { useId } from 'react';
import { messages } from '@/lib/messages.pt-BR';
import type { Intent, IntentOptions } from './api';

const m = messages.weekRequest;

/**
 * Lista das sete intenções, com a recomendada no alto, destacada e com a razão do motor.
 * A intenção recusada fica desabilitada e mostra o motivo logo abaixo.
 */
export function IntentPicker({ options, value, onChange }: { options: IntentOptions; value: Intent | ''; onChange: (i: Intent) => void }) {
  const group = useId();
  const ordered = [...options.options].sort((a, b) => Number(b.intent === options.recommended) - Number(a.intent === options.recommended));
  return (
    <fieldset className="space-y-2">
      <legend className="text-sm font-medium">{m.intentLegend}</legend>
      {ordered.map((o) => {
        const isRec = o.intent === options.recommended;
        const id = `${group}-${o.intent}`;
        const noteId = `${id}-note`;
        return (
          <div key={o.intent} className={`rounded border p-2 ${isRec ? 'border-2 border-[var(--accent)]' : 'border-gray-300'}`}>
            <label htmlFor={id} className="flex min-h-11 items-center gap-3">
              <input id={id} type="radio" name={`${group}-intent`} value={o.intent} checked={value === o.intent} disabled={!o.allowed}
                aria-describedby={o.allowed && !isRec ? undefined : noteId} onChange={() => onChange(o.intent)} className="h-5 w-5 shrink-0" />
              <span className="min-w-0 break-words font-medium">
                {m.intentName[o.intent] ?? o.intent}
                {isRec && <span className="ml-2 rounded bg-[var(--accent)] px-2 py-0.5 text-xs text-[var(--accent-fg)]">{m.recommended}</span>}
              </span>
            </label>
            {(isRec || !o.allowed) && (
              <p id={noteId} className="pl-8 text-sm">
                {!o.allowed ? o.disabledReason : options.reasons.join(' ')}
              </p>
            )}
          </div>
        );
      })}
    </fieldset>
  );
}
