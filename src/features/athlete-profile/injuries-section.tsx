'use client';
import { useState, type FormEvent } from 'react';
import { apiBrowser } from '@/api/browser';
import type { components } from '@/api/schema';
import { attempt, btnClass, errorClass, errorText, Field, primaryClass, ResponsiveTable, selectClass, useDetail, type Column } from '@/features/shared';
import { messages } from '@/lib/messages.pt-BR';
import { guarded } from './api-details';
import { formatDay, todayIso } from './dates';
import { ConsentMissing, NoPermission, SectionState } from './section-state';

type Injury = components['schemas']['AthleteInjury'];
type Pattern = components['schemas']['CatalogCodeName'];
type Region = Injury['region'];
const m = messages.profile.injuries;
type Note = { kind: 'ok' | 'error'; text: string };
const MAX_NOTE = 300;
const REGIONS = Object.keys(m.region) as Region[];

/** Nenhuma destas mensagens leva região, nota ou data da lesão: só texto fixo. */
function NewInjury({ athleteId, patterns, onSaved, onLost }: { athleteId: string; patterns: Pattern[]; onSaved: () => void; onLost: () => void }) {
  const [region, setRegion] = useState('');
  const [pattern, setPattern] = useState('');
  const [text, setText] = useState('');
  const [started, setStarted] = useState(() => todayIso());
  const [busy, setBusy] = useState(false);
  const [regionError, setRegionError] = useState<string | null>(null);
  const [note, setNote] = useState<Note | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    if (!region) { setRegionError(m.regionRequired); return; }
    setRegionError(null); setBusy(true); setNote(null);
    const r = await attempt(() => apiBrowser.POST('/v1/athletes/{athleteId}/injuries', {
      params: { path: { athleteId } },
      body: { region: region as Region, startedOn: started, ...(pattern ? { patternCode: pattern } : {}), ...(text.trim() ? { note: text.trim() } : {}) },
    }));
    setBusy(false);
    if (r.ok) { setRegion(''); setPattern(''); setText(''); setNote({ kind: 'ok', text: m.saved }); onSaved(); return; }
    if (r.status === 403 && r.code === 'CONSENT_REQUIRED') { onLost(); return; }
    if (r.status === 409) { setNote({ kind: 'error', text: m.conflict }); onSaved(); return; } // outro treinador registrou a mesma lesão: o texto fica
    if (r.status === 400 || r.status === 422) setNote({ kind: 'error', text: m.rejected });
    else if (r.status === 403) setNote({ kind: 'error', text: m.forbidden });
    else if (r.status === 404) setNote({ kind: 'error', text: m.notFound });
    else setNote({ kind: 'error', text: errorText(r) });
  }

  return (
    <form onSubmit={(e) => { void submit(e); }} className="space-y-3" aria-label={m.newTitle} noValidate>
      <h3 className="font-semibold">{m.newTitle}</h3>
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label htmlFor="injury-region" className="block text-sm font-medium">{m.regionField}</label>
          <select id="injury-region" required className={selectClass} value={region} disabled={busy} aria-invalid={regionError ? true : undefined} aria-describedby={regionError ? 'injury-region-err' : undefined}
            onChange={(e) => { setRegion(e.target.value); setRegionError(null); }}>
            <option value="">{m.regionChoose}</option>
            {REGIONS.map((r) => <option key={r} value={r}>{m.region[r]}</option>)}
          </select>
          {regionError && <p id="injury-region-err" role="alert" className={errorClass}>{regionError}</p>}
        </div>
        <div>
          <label htmlFor="injury-pattern" className="block text-sm font-medium">{m.patternField} {messages.form.optional}</label>
          <select id="injury-pattern" className={selectClass} value={pattern} disabled={busy} onChange={(e) => setPattern(e.target.value)}>
            <option value="">{m.patternNone}</option>
            {patterns.map((p) => <option key={p.code} value={p.code}>{p.namePt}</option>)}
          </select>
        </div>
      </div>
      {region === 'other' && <p role="status" className="rounded border border-gray-500 p-3 text-sm font-medium">{m.other}</p>}
      <div>
        <label htmlFor="injury-note" className="block text-sm font-medium">{m.note} {messages.form.optional}</label>
        <textarea id="injury-note" rows={3} maxLength={MAX_NOTE} value={text} disabled={busy} aria-describedby="injury-note-count" autoComplete="off" spellCheck={false}
          className="mt-1 block w-full rounded border border-gray-500 px-3 py-2 focus-visible:outline-2 focus-visible:outline-offset-2" onChange={(e) => setText(e.target.value)} />
        <p id="injury-note-count" className="mt-1 text-sm">{m.noteCount(text.length)}</p>
      </div>
      <Field label={m.started} type="date" max={todayIso()} value={started} disabled={busy} onChange={(e) => setStarted(e.target.value)} />
      <button type="submit" className={primaryClass} disabled={busy}>{busy ? m.saving : m.save}</button>
      {note && <p role={note.kind === 'ok' ? 'status' : 'alert'} className={note.kind === 'ok' ? 'text-sm' : errorClass}>{note.text}</p>}
    </form>
  );
}

function Ready({ athleteId, injuries, patterns, reload, onLost }: { athleteId: string; injuries: Injury[]; patterns: Pattern[]; reload: () => void; onLost: () => void }) {
  const [note, setNote] = useState<Note | null>(null);
  const [closing, setClosing] = useState<string | null>(null);
  const [asking, setAsking] = useState<string | null>(null); // encerrar volta a liberar exercícios para a região: a pessoa confirma antes
  const patternName = (code: string | null) => (code ? patterns.find((p) => p.code === code)?.namePt ?? code : messages.audit.dash);

  async function close(i: Injury) {
    if (closing) return;
    setClosing(i.id); setNote(null);
    const r = await attempt(() => apiBrowser.PATCH('/v1/athletes/{athleteId}/injuries/{injuryId}', { params: { path: { athleteId, injuryId: i.id } }, body: { status: 'closed' } }));
    setClosing(null); setAsking(null);
    if (r.ok) setNote({ kind: 'ok', text: m.closed });
    else if (r.status === 403 && r.code === 'CONSENT_REQUIRED') { onLost(); return; }
    else if (r.status === 422) setNote({ kind: 'error', text: m.alreadyClosed });
    else if (r.status === 404) setNote({ kind: 'error', text: m.gone });
    else setNote({ kind: 'error', text: errorText(r) });
    if (r.ok || r.status === 422 || r.status === 404) reload(); // a tela passa a mostrar o que a API confirmou
  }

  const columns: Column<Injury>[] = [
    { key: 'region', label: m.cols.region, cell: (i) => m.region[i.region] ?? i.region },
    { key: 'pattern', label: m.cols.pattern, cell: (i) => patternName(i.patternCode) },
    { key: 'note', label: m.cols.note, cell: (i) => i.note ?? messages.audit.dash },
    { key: 'dates', label: m.cols.dates, cell: (i) => (i.closedOn ? m.until(formatDay(i.startedOn), formatDay(i.closedOn)) : m.since(formatDay(i.startedOn))) },
    { key: 'status', label: m.cols.status, cell: (i) => m.status[i.status] ?? i.status },
    { key: 'actions', label: m.cols.actions, cell: (i) => {
      if (i.status !== 'active') return messages.audit.dash;
      const region = m.region[i.region] ?? i.region;
      if (asking !== i.id) return <button type="button" className={btnClass} aria-label={m.closeLabel(region)} disabled={closing !== null} onClick={() => { setNote(null); setAsking(i.id); }}>{m.close}</button>;
      return (
        <div role="alertdialog" aria-label={m.closeLabel(region)} className="space-y-2">
          <p className="text-sm">{m.closeAsk}</p>
          <div className="flex flex-wrap gap-2">
            <button type="button" className={btnClass} disabled={closing !== null} onClick={() => { void close(i); }}>{m.closeYes}</button>
            <button type="button" className={btnClass} disabled={closing !== null} onClick={() => setAsking(null)}>{m.closeNo}</button>
          </div>
        </div>
      );
    } },
  ];
  return (
    <div className="space-y-4">
      {injuries.length === 0 ? <p role="status">{m.empty}</p> : <ResponsiveTable label={m.list} rows={injuries} columns={columns} />}
      {note && <p role={note.kind === 'ok' ? 'status' : 'alert'} className={note.kind === 'ok' ? 'text-sm' : errorClass}>{note.text}</p>}
      <NewInjury athleteId={athleteId} patterns={patterns} onSaved={reload} onLost={onLost} />
    </div>
  );
}

function Loaded({ athleteId, patterns }: { athleteId: string; patterns: Pattern[] }) {
  const detail = useDetail(() => guarded(() => apiBrowser.GET('/v1/athletes/{athleteId}/injuries', { params: { path: { athleteId } } })));
  const [lostNow, setLostNow] = useState(false);
  const { state } = detail;
  const lost = () => { setLostNow(true); void detail.reload(); }; // recarrega sem silêncio: a lista antiga sai da memória da tela
  const recheck = () => { setLostNow(false); void detail.reload(); };
  const hidden = state.status === 'ready' && (state.data.consentRequired || state.data.value.hiddenByConsent);
  if (hidden) {
    return (
      <div className="space-y-2">
        {lostNow && <p role="alert" className="text-sm font-medium">{m.consentLost}</p>}
        <ConsentMissing onRecheck={recheck} />
      </div>
    );
  }
  if (state.status === 'ready' && !state.data.consentRequired) {
    return <Ready athleteId={athleteId} injuries={state.data.value.injuries} patterns={patterns} reload={() => { void detail.reload(true); }} onLost={lost} />;
  }
  return <SectionState status={state.status === 'ready' ? 'error' : state.status} slow={detail.slow} onRetry={recheck} />;
}

/**
 * Seção "Lesões". Dado de saúde: só existe na tela com a autorização `health` do aluno.
 * Quando a API recusa por falta dela (na leitura ou em qualquer escrita), a lista e o formulário são apagados da tela.
 * Administrador nunca lê lesão: a seção nem faz o pedido.
 */
export function InjuriesSection({ athleteId, allowed, patterns }: { athleteId: string; allowed: boolean; patterns: Pattern[] }) {
  return (
    <section aria-labelledby="profile-injuries" className="space-y-3">
      <h2 id="profile-injuries" className="text-lg font-semibold">{m.title}</h2>
      <p className="rounded border border-gray-500 p-3 text-sm font-medium">{m.warning}</p>
      {allowed ? <Loaded athleteId={athleteId} patterns={patterns} /> : <NoPermission />}
    </section>
  );
}
