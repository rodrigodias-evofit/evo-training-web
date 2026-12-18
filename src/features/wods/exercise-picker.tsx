'use client';
import { useEffect, useId, useState } from 'react';
import { apiBrowser } from '@/api/browser';
import { attempt, errorClass, fieldClass, selectClass, useDebounced } from '@/features/shared';
import { messages } from '@/lib/messages.pt-BR';

const m = messages.wods.editor;
export type Pick = { id: string; name: string };

/** Busca exercícios do catálogo pelo nome; só pergunta à API quando há texto. Uma resposta antiga nunca troca a mais nova. */
function useSearch(text: string) {
  const q = useDebounced(text.trim(), 300);
  const [hits, setHits] = useState<{ q: string; items: Pick[] } | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!q) return undefined;
    let stale = false;
    void attempt(() => apiBrowser.GET('/v1/catalog/exercises', { params: { query: { q, limit: 20 } } })).then((r) => {
      if (stale) return;
      setFailed(!r.ok);
      if (r.ok) setHits({ q, items: r.data.items.map((e) => ({ id: e.id, name: e.namePt })) });
    });
    return () => { stale = true; };
  }, [q]);
  return { items: q && hits?.q === q ? hits.items : [], failed: Boolean(q) && failed };
}

/** Campo de busca e lista de resultados para escolher um exercício. `label` diz de qual movimento é o campo. */
export function ExercisePicker({ label, value, onChange, error, optional }: {
  label: string; value: Pick | null; onChange: (p: Pick | null) => void; error?: string | null; optional?: boolean;
}) {
  const id = useId();
  const [text, setText] = useState('');
  const { items, failed } = useSearch(text);
  const options = [...(value ? [value] : []), ...items.filter((e) => e.id !== value?.id)];
  const errId = `${id}-err`;
  return (
    <div className="space-y-2">
      <div>
        <label htmlFor={`${id}-q`} className="block text-sm font-medium">{m.searchExercise(label)}</label>
        <input id={`${id}-q`} type="search" maxLength={80} autoComplete="off" className={fieldClass} value={text} onChange={(e) => setText(e.target.value)} aria-describedby={`${id}-hint`} />
        <p id={`${id}-hint`} className="mt-1 text-sm">{m.searchHint}</p>
        {failed && <p role="alert" className={errorClass}>{m.searchFailed}</p>}
      </div>
      <div>
        <label htmlFor={`${id}-s`} className="block text-sm font-medium">{m.pickExercise(label)}</label>
        <select id={`${id}-s`} className={selectClass} value={value?.id ?? ''} aria-invalid={error ? true : undefined} aria-describedby={error ? errId : undefined}
          onChange={(e) => onChange(options.find((o) => o.id === e.target.value) ?? null)}>
          <option value="">{optional ? m.noExercise : m.choose}</option>
          {options.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
        </select>
        {error && <p id={errId} role="alert" className={errorClass}>{error}</p>}
      </div>
    </div>
  );
}
