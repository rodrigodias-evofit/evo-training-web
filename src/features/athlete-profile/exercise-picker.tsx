'use client';
import { useEffect, useId, useState } from 'react';
import { apiBrowser } from '@/api/browser';
import type { components } from '@/api/schema';
import { attempt, errorClass, fieldClass, useDebounced } from '@/features/shared';
import { messages } from '@/lib/messages.pt-BR';

type Exercise = components['schemas']['Exercise'];
export type Picked = { id: string; namePt: string };
const m = messages.profile.marks;
type Found = { status: 'idle' } | { status: 'loading' } | { status: 'error' } | { status: 'ready'; items: Exercise[] };

/** Busca de exercício de força (rota do catálogo com `kind=strength`). O texto do campo só serve para buscar. */
export function ExercisePicker({ picked, onPick, error, disabled }: { picked: Picked | null; onPick: (p: Picked | null) => void; error?: string | null; disabled?: boolean }) {
  const id = useId();
  const [text, setText] = useState('');
  const q = useDebounced(text.trim(), 300);
  const [found, setFound] = useState<Found>({ status: 'idle' });
  useEffect(() => {
    if (q.length === 0) return; // sem texto, nada a buscar (o estado "idle" já vale)
    let off = false;
    void (async () => {
      setFound({ status: 'loading' });
      const r = await attempt(() => apiBrowser.GET('/v1/catalog/exercises', { params: { query: { q: q.slice(0, 80), kind: 'strength', limit: 20 } } }));
      if (!off) setFound(r.ok ? { status: 'ready', items: r.data.items } : { status: 'error' });
    })();
    return () => { off = true; };
  }, [q]);
  const shown = q.length === 0 ? { status: 'idle' as const } : found;
  return (
    <div className="space-y-2">
      <div>
        <label htmlFor={id} className="block text-sm font-medium">{m.search}</label>
        <input id={id} type="search" className={fieldClass} value={text} disabled={disabled} autoComplete="off" aria-describedby={`${id}-hint`} aria-invalid={error ? true : undefined}
          onChange={(e) => { setText(e.target.value); if (picked) onPick(null); }} />
        <p id={`${id}-hint`} className="mt-1 text-sm">{m.searchHint}</p>
      </div>
      {picked && <p role="status" className="text-sm font-medium">{m.chosen(picked.namePt)}</p>}
      {error && <p role="alert" className={errorClass}>{error}</p>}
      {!picked && shown.status === 'loading' && <p role="status" className="text-sm">{messages.state.loading}</p>}
      {!picked && shown.status === 'error' && <p role="alert" className={errorClass}>{m.searchError}</p>}
      {!picked && shown.status === 'ready' && (shown.items.length === 0
        ? <p role="status" className="text-sm">{m.noResults}</p>
        : (
          <ul aria-label={m.results} className="space-y-1">
            {shown.items.map((x) => (
              <li key={x.id}>
                <button type="button" aria-label={m.pick(x.namePt)} disabled={disabled} onClick={() => onPick({ id: x.id, namePt: x.namePt })}
                  className="min-h-11 w-full rounded border border-gray-500 px-3 py-2 text-left focus-visible:outline-2 focus-visible:outline-offset-2">{x.namePt}</button>
              </li>
            ))}
          </ul>
        ))}
    </div>
  );
}
