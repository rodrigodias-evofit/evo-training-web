'use client';
import { apiBrowser } from '@/api/browser';
import type { components } from '@/api/schema';
import { LoadView } from '@/features/auth';
import { btnClass, useCursorList } from '@/features/shared';
import { messages } from '@/lib/messages.pt-BR';

type Athlete = components['schemas']['AthleteListItem'];
const m = messages.cohorts;

/**
 * Alunos para marcar na turma. A API entrega ao treinador só os alunos ativos vinculados a ele. `extra` traz quem já está na turma
 * e não aparece na lista (por exemplo, um aluno desativado), para a pessoa poder desmarcar.
 */
export function AthletePicker({ selected, onChange, extra = [], hint }: {
  selected: string[]; onChange: (ids: string[]) => void; extra?: { athleteId: string; name: string }[]; hint: string;
}) {
  const list = useCursorList<Athlete>((cursor) => apiBrowser.GET('/v1/athletes', { params: { query: { status: 'active', ...(cursor ? { cursor } : {}), limit: 100 } } }));
  const toggle = (id: string, on: boolean) => onChange(on ? (selected.includes(id) ? selected : [...selected, id]) : selected.filter((x) => x !== id));
  return (
    <LoadView state={list.state} slow={list.slow} reload={() => { void list.reload(); }}>
      {() => {
        const ids = new Set(list.items.map((a) => a.id));
        const rows = [...extra.filter((e) => !ids.has(e.athleteId)).map((e) => ({ id: e.athleteId, name: e.name })), ...list.items.map((a) => ({ id: a.id, name: a.name }))];
        return (
          <fieldset aria-describedby="athlete-picker-hint" className="min-w-0 space-y-1">
            <legend className="text-sm font-medium">{m.membersLegend}</legend>
            <p id="athlete-picker-hint" className="text-sm">{hint}</p>
            {rows.length === 0 && <p>{m.membersNone}</p>}
            {rows.map((a) => (
              <label key={a.id} className="flex min-h-11 items-center gap-3 text-sm">
                <input type="checkbox" className="size-6 shrink-0" checked={selected.includes(a.id)} onChange={(e) => toggle(a.id, e.target.checked)} />
                <span className="min-w-0 break-words">{a.name}</span>
              </label>
            ))}
            {list.moreFailed && <p role="alert" className="text-sm font-medium text-red-800">{m.loadMoreError}</p>}
            {list.hasMore && <button type="button" className={btnClass} disabled={list.loadingMore} onClick={() => { void list.loadMore(); }}>{m.loadMore}</button>}
          </fieldset>
        );
      }}
    </LoadView>
  );
}
