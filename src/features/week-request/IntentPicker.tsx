'use client';
import { useId } from 'react';
import { selectClass } from '@/features/shared';
import { messages } from '@/lib/messages.pt-BR';
import type { Intent, IntentOptions } from './api';

const m = messages.weekRequest;

export function IntentPicker({ options, value, onChange }: { options: IntentOptions; value: Intent | ''; onChange: (i: Intent) => void }) {
  const id = useId();
  const ordered = [...options.options].sort((a, b) => Number(b.intent === options.recommended) - Number(a.intent === options.recommended));
  const disabled = ordered.filter((o) => !o.allowed && o.disabledReason);
  return (
    <div className="min-w-0 space-y-2">
      <label htmlFor={id} className="block">{m.intentLegend}</label>
      <select id={id} required className={selectClass} value={value} aria-describedby={`${id}-help`}
        onChange={(e) => onChange(e.target.value as Intent)}>
        <option value="" disabled>{m.intentPlaceholder}</option>
        {ordered.map((o) => {
          const name = m.intentName[o.intent] ?? o.intent;
          return (
            <option key={o.intent} value={o.intent} disabled={!o.allowed}>
              {o.intent === options.recommended ? m.recommendedLabel(name) : name}
            </option>
          );
        })}
      </select>
      <div id={`${id}-help`} className="space-y-1 text-sm">
        {(!value || value === options.recommended) && options.reasons.length > 0 && <p>{options.reasons.join(' ')}</p>}
        {disabled.map((o) => <p key={o.intent}>{o.disabledReason}</p>)}
      </div>
    </div>
  );
}
