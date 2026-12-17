'use client';
import { useState, type FormEvent } from 'react';
import { apiBrowser } from '@/api/browser';
import type { components } from '@/api/schema';
import { attempt, btnClass, errorText, primaryClass, selectClass, useTeamUsers } from '@/features/shared';
import { messages } from '@/lib/messages.pt-BR';

type CoachRef = components['schemas']['CoachRef'];
type Note = { kind: 'ok' | 'error'; text: string };
const m = messages.athletes;

/** Seletor de treinador do administrador. Depois de cada resposta a tela relê o aluno e mostra o treinador que a API confirmou. */
export function CoachSelect({ athleteId, current, onChanged }: { athleteId: string; current: CoachRef | null; onChanged: () => Promise<void> }) {
  const coaches = useTeamUsers({ role: 'coach', status: 'active' });
  const [picked, setPicked] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<Note | null>(null);
  const list = coaches.state.status === 'ready' ? coaches.state.users : [];
  const wanted = picked ?? current?.id ?? '';
  const value = list.some((c) => c.id === wanted) ? wanted : '';

  async function save(e: FormEvent) {
    e.preventDefault();
    if (!value || busy) return;
    setBusy(true);
    setNote(null);
    const r = await attempt(() => apiBrowser.PUT('/v1/team/athletes/{athleteId}/coach', { params: { path: { athleteId } }, body: { coachId: value } }));
    if (r.ok) {
      const name = list.find((c) => c.id === r.data.coachId)?.name ?? '';
      setNote({ kind: 'ok', text: m.coachSaved(name) });
    } else if (r.status === 409) {
      setNote({ kind: 'error', text: m.coachConflict });
    } else if (r.status === 422 && r.code === 'ROLE_INVALID') {
      setNote({ kind: 'error', text: m.coachDisabled });
      coaches.reload();
    } else if (r.status === 0 || r.status >= 500) {
      setNote({ kind: 'error', text: r.offline ? errorText(r) : m.coachFailed });
    } else {
      setNote({ kind: 'error', text: errorText(r) });
    }
    setPicked(null);
    await onChanged(); // mostra o que a API tem agora, também depois de erro
    setBusy(false);
  }

  if (coaches.state.status === 'loading') return <p role="status">{messages.state.loading}</p>;
  if (coaches.state.status === 'error') {
    return (
      <div className="space-y-2">
        <p role="alert" className="text-sm font-medium text-red-800">{m.coachesError}</p>
        <button type="button" className={btnClass} onClick={coaches.reload}>{messages.state.retry}</button>
      </div>
    );
  }
  return (
    <form onSubmit={(e) => { void save(e); }} className="max-w-md space-y-3">
      <div>
        <label htmlFor="coach-select" className="block text-sm font-medium">{m.coachField}</label>
        <select id="coach-select" className={selectClass} value={value} disabled={busy} onChange={(e) => setPicked(e.target.value)}>
          <option value="" disabled>{list.length === 0 ? m.coachesEmpty : m.coachChoose}</option>
          {list.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
      </div>
      <button type="submit" className={primaryClass} disabled={busy || !value || value === current?.id}>{busy ? m.saving : m.coachSave}</button>
      {note && <p role={note.kind === 'ok' ? 'status' : 'alert'} className={note.kind === 'ok' ? 'text-sm' : 'text-sm font-medium text-red-800'}>{note.text}</p>}
    </form>
  );
}
