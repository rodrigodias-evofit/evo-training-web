'use client';
import { useEffect, useId, useState } from 'react';
import { apiBrowser } from '@/api/browser';
import type { components } from '@/api/schema';
import { attempt, errorClass, fieldClass, useDebounced } from '@/features/shared';
import { messages } from '@/lib/messages.pt-BR';

const m = messages.weekReview;
type Found = { q: string; status: 'error' } | { q: string; status: 'ready'; items: components['schemas']['Exercise'][] };

/** Busca de exercício no catálogo (rota 40). O texto do campo só serve para buscar. */
export function ExerciseSearch({ onPick, onBack, inputId }: { onPick: (e: { id: string; name: string }) => void; onBack?: () => void; inputId?: string }) {
  const auto = useId();
  const id = inputId ?? auto;
  const [text, setText] = useState('');
  const q = useDebounced(text.trim(), 300);
  const [found, setFound] = useState<Found | null>(null);
  useEffect(() => {
    if (q.length === 0) return;
    let off = false;
    void (async () => {
      const r = await attempt(() => apiBrowser.GET('/v1/catalog/exercises', { params: { query: { q: q.slice(0, 80), limit: 20 } } }));
      if (!off) setFound(r.ok ? { q, status: 'ready', items: r.data.items } : { q, status: 'error' });
    })();
    return () => { off = true; };
  }, [q]);
  const term = text.trim();
  const shown = term && found?.q === term ? found : null;
  return (
    <div className="space-y-2">
      <label htmlFor={id} className="block">{m.searchLabel}</label>
      <input id={id} type="search" maxLength={80} className={fieldClass} value={text} autoComplete="off" aria-describedby={`${id}-hint`} onChange={(e) => setText(e.target.value)} />
      <p id={`${id}-hint`} className="text-sm">{m.searchHint}</p>
      {term && !shown && <p role="status" className="text-sm">{messages.state.loading}</p>}
      {shown?.status === 'error' && <p role="alert" className={errorClass}>{m.searchError}</p>}
      {shown?.status === 'ready' && (shown.items.length === 0 ? <p role="status" className="text-sm">{m.searchNone}</p> : (
        <ul aria-label={m.searchResults} className="space-y-1">
          {shown.items.map((x) => (
            <li key={x.id}>
              <button type="button" aria-label={m.pick(x.namePt)} onClick={() => onPick({ id: x.id, name: x.namePt })}
                className="gg-secondary w-full justify-start text-left">{x.namePt}</button>
            </li>
          ))}
        </ul>
      ))}
      {onBack && <button type="button" onClick={onBack} className="gg-secondary">{m.searchCancel}</button>}
    </div>
  );
}
