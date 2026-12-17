'use client';
import { useEffect, useState } from 'react';
import { apiBrowser } from '@/api/browser';
import { attempt, btnClass, errorClass, fieldClass, primaryClass, selectClass, useDebounced } from '@/features/shared';
import { messages } from '@/lib/messages.pt-BR';
import { catalogErrorText } from './catalog-error';
import { nameOf, type CatalogMeta, type Exercise, type ExerciseDetail } from './types';

const m = messages.catalog;
type Pick = { id: string; namePt: string };
type RowError = { index: number; reason: string };

/** Busca exercícios pelo nome; só pergunta à API quando há texto. Uma resposta antiga nunca troca a mais nova. */
function useSearch(text: string, own: string, missing: string) {
  const q = useDebounced(text.trim(), 300);
  const [hits, setHits] = useState<{ q: string; items: Exercise[] } | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!q) return undefined;
    let stale = false;
    void attempt(() => apiBrowser.GET('/v1/catalog/exercises', { params: { query: { q, limit: 20 } } })).then((r) => {
      if (stale) return;
      setFailed(!r.ok);
      if (r.ok) setHits({ q, items: r.data.items });
    });
    return () => { stale = true; };
  }, [q]);
  // O contrato exige substituto que não exija o equipamento ausente; a API decide, a tela só evita o óbvio.
  const items = q && hits?.q === q ? hits.items.filter((e) => e.id !== own && !e.equipment.includes(missing)) : [];
  return { items, failed: Boolean(q) && failed };
}

function Row({ code, label, own, value, onChange, error }: {
  code: string; label: string; own: string; value: Pick | null; onChange: (p: Pick | null) => void; error: string | null;
}) {
  const [text, setText] = useState('');
  const { items, failed } = useSearch(text, own, code);
  const options = [...(value ? [{ id: value.id, namePt: value.namePt }] : []), ...items.filter((e) => e.id !== value?.id).map((e) => ({ id: e.id, namePt: e.namePt }))];
  return (
    <div className="space-y-2 rounded border border-gray-300 p-3">
      <p className="font-medium">{m.substituteLine(label)}</p>
      <div>
        <label htmlFor={`sub-q-${code}`} className="block text-sm">{m.substituteSearch(label)}</label>
        <input id={`sub-q-${code}`} type="search" maxLength={80} autoComplete="off" className={fieldClass} value={text} onChange={(e) => setText(e.target.value)} aria-describedby={`sub-h-${code}`} />
        <p id={`sub-h-${code}`} className="mt-1 text-sm">{m.substituteHint}</p>
        {failed && <p role="alert" className={errorClass}>{m.substituteSearchFailed}</p>}
      </div>
      <div>
        <label htmlFor={`sub-s-${code}`} className="block text-sm">{m.substitutePick(label)}</label>
        <select id={`sub-s-${code}`} className={selectClass} aria-invalid={error ? true : undefined} aria-describedby={error ? `sub-e-${code}` : undefined}
          value={value?.id ?? ''} onChange={(e) => onChange(options.find((o) => o.id === e.target.value) ?? null)}>
          <option value="">{m.substituteNone}</option>
          {options.map((o) => <option key={o.id} value={o.id}>{o.namePt}</option>)}
        </select>
        {error && <p id={`sub-e-${code}`} role="alert" className={errorClass}>{error}</p>}
      </div>
    </div>
  );
}

/** Uma linha por equipamento do exercício. A lista inteira é trocada de uma vez; a tela mostra o que a API devolve. */
export function SubstitutesEditor({ exercise, meta, onSaved, onCancel }: {
  exercise: ExerciseDetail; meta: CatalogMeta | undefined; onSaved: (d: ExerciseDetail['substitutes']) => void; onCancel: () => void;
}) {
  const [picked, setPicked] = useState<Record<string, Pick | null>>(() => Object.fromEntries(exercise.substitutes.map((s) => [s.missingEquipmentCode, s.substitute])));
  const [saving, setSaving] = useState(false);
  const [rowError, setRowError] = useState<RowError | null>(null);
  const [general, setGeneral] = useState<string | null>(null);

  async function save() {
    setSaving(true);
    setRowError(null);
    setGeneral(null);
    const substitutes = exercise.equipment.flatMap((code) => (picked[code] ? [{ missingEquipmentCode: code, substituteId: picked[code].id }] : []));
    let raw: unknown;
    const r = await attempt(async () => {
      const x = await apiBrowser.PUT('/v1/catalog/exercises/{id}/substitutes', { params: { path: { id: exercise.id } }, body: { substitutes } });
      raw = x.error;
      return x;
    });
    setSaving(false);
    if (r.ok) return onSaved(r.data.substitutes);
    const d = (raw as { error?: { details?: unknown[] } } | undefined)?.error?.details?.[0] as Partial<RowError> | undefined;
    if (r.code === 'SUBSTITUTE_INVALID' && typeof d?.index === 'number') setRowError({ index: d.index, reason: String(d.reason) });
    setGeneral(catalogErrorText(r));
  }

  const chosen = exercise.equipment.filter((c) => picked[c]);
  const failing = rowError ? chosen[rowError.index] : undefined; // `index` conta os itens enviados, na ordem do envio
  return (
    <div className="space-y-3">
      {exercise.equipment.map((code) => (
        <Row key={code} code={code} label={nameOf(meta?.equipment, code)} own={exercise.id} value={picked[code] ?? null}
          error={failing === code ? `${m.errors.SUBSTITUTE_INVALID} ${m.substituteReason[rowError!.reason] ?? ''}`.trim() : null}
          onChange={(p) => { setPicked((o) => ({ ...o, [code]: p })); setRowError(null); }} />
      ))}
      {general && !failing && <p role="alert" className={errorClass}>{general}</p>}
      <div className="flex flex-wrap gap-3">
        <button type="button" className={primaryClass} disabled={saving} onClick={() => { void save(); }}>{saving ? messages.form.saving : m.substituteSave}</button>
        <button type="button" className={btnClass} disabled={saving} onClick={onCancel}>{m.cancel}</button>
      </div>
    </div>
  );
}
