'use client';
import Link from 'next/link';
import { useMemo, useRef, useState, type FormEvent } from 'react';
import { StateEmpty, StateError, StateForbidden, StateLoading, StateOffline } from '@/components/states';
import { nav, SessionRevoked } from '@/features/auth';
import { btnClass, Field, primaryClass } from '@/features/shared';
import { messages } from '@/lib/messages.pt-BR';
import { formatDay } from './dates';
import { createWeek, type CreateWeekBody, type Intent, type IntentOptions, type StartedFrom } from './api';
import { useIntentOptions } from './hooks';
import { IntentPicker } from './IntentPicker';
import { createKeyHolder, keepsKey } from './key-holder';
import { createWeekErrorText, missingFields } from './week-errors';

const m = messages.weekRequest;
const linkClass = 'inline-flex min-h-11 items-center';

function Form({ athleteId, options, startDate, onDate, onReload }: { athleteId: string; options: IntentOptions; startDate: string; onDate: (d: string) => void; onReload: () => void }) {
  const [intentPick, setIntentPick] = useState<Intent | ''>('');
  const [fromPick, setFromPick] = useState<StartedFrom>('empty');
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inFlight = useRef(false); // o clique duplo não passa: `busy` só vale depois da renderização
  const holder = useMemo(() => createKeyHolder(), []);

  // A data nova pode mudar o que vale: a escolha que deixou de valer some sem apagar nada do resto.
  const intent: Intent | '' = options.options.some((o) => o.intent === intentPick && o.allowed) ? intentPick : '';
  const startedFrom: StartedFrom = fromPick === 'previous' && !options.previousPublished ? 'empty' : fromPick;
  const needsBox = options.restrictionConfirmRequired;
  const profileMissing = options.profileMissing.length > 0;
  const ready = startDate !== '' && intent !== '' && (!needsBox || confirmed) && !profileMissing;

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!ready || inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setError(null);
    const body: CreateWeekBody = { startDate, intent, startedFrom, ...(needsBox ? { restrictionConfirmed: true } : {}) };
    const r = await createWeek(athleteId, body, holder.keyFor({ athleteId, body }));
    if (r.ok) { holder.done(); nav.goTo(`/weeks/${r.data.versionId}`); return; } // a tela segue "ocupada" até a página trocar
    if (!keepsKey(r)) holder.done();
    setError(createWeekErrorText(r) + (r.code === 'WEEK_OVERLAP' && typeof r.details.startDate === 'string' ? ` ${m.overlapWith(formatDay(r.details.startDate))}` : ''));
    inFlight.current = false;
    setBusy(false);
    if (r.code === 'WEEK_OVERLAP' || r.code === 'WEEK_RULE_VIOLATION' || r.code === 'VALIDATION_FAILED') onReload();
  }

  return (
    <form onSubmit={(e) => { void submit(e); }} className="space-y-6" noValidate>
      <Field type="date" label={m.startDate} hint={m.startDateHint} value={startDate} onChange={(e) => onDate(e.target.value)} required />
      <IntentPicker options={options} value={intent} onChange={setIntentPick} />
      <fieldset className="space-y-2">
        <legend>{m.startedFromLegend}</legend>
        {(['empty', 'previous', 'ai'] as const).map((k) => {
          const disabled = k === 'previous' && !options.previousPublished;
          const id = `from-${k}`;
          const note = k === 'previous' ? (options.previousPublished ? m.previousFrom(formatDay(options.previousPublished.startDate)) : m.previousUnavailable) : k === 'ai' ? m.aiHint : m.emptyHint;
          return (
            <div key={k}>
              <label htmlFor={id} className="flex min-h-11 items-center gap-3">
                <input id={id} type="radio" name="startedFrom" value={k} checked={startedFrom === k} disabled={disabled} aria-describedby={note ? `${id}-note` : undefined}
                  onChange={() => setFromPick(k)} className="h-5 w-5 shrink-0" />
                <span>{m.startedFrom[k]}</span>
              </label>
              {note && <p id={`${id}-note`} className="pl-8 text-sm">{note}</p>}
            </div>
          );
        })}
      </fieldset>
      {needsBox && (
        <div>
          <label className="flex min-h-11 items-center gap-3">
            <input type="checkbox" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} aria-describedby="restriction-help" className="h-5 w-5 shrink-0" />
            <span>{m.restrictionBox}</span>
          </label>
          <p id="restriction-help" className="pl-8 text-sm">{m.restrictionHelp}</p>
        </div>
      )}
      {profileMissing && (
        <div role="alert" className="space-y-1 gg-card p-4">
          <p>{m.profileIncomplete(missingFields(options.profileMissing))}</p>
          <Link href={`/athletes/${athleteId}/profile`} className={linkClass}>{m.profileLink}</Link>
        </div>
      )}
      <div role="status" aria-live="polite">{busy && m.submitting}</div>
      {error && <p role="alert" className="gg-error">{error}</p>}
      <div className="flex flex-wrap gap-3">
        <button type="submit" disabled={!ready || busy} className={primaryClass}>{busy ? m.submitting : m.submit}</button>
        <Link href={`/athletes/${athleteId}`} className={`${btnClass} inline-flex items-center`}>{m.back}</Link>
      </div>
    </form>
  );
}

/** Tela "Nova semana": data, intenção, ponto de partida e, quando vale, a confirmação das restrições. */
export function NewWeekForm({ athleteId, athleteName }: { athleteId: string; athleteName?: string }) {
  const [startDate, setStartDate] = useState('');
  const options = useIntentOptions(athleteId, startDate);
  const { state } = options;
  let body;
  switch (state.status) {
    case 'loading': body = <StateLoading onRetry={() => { void options.reload(); }} />; break;
    case 'offline': body = <StateOffline />; break;
    case 'forbidden': body = <StateForbidden />; break;
    case 'revoked': body = <SessionRevoked />; break;
    case 'error': body = <StateError onRetry={() => { void options.reload(); }} />; break;
    case 'notFound': body = <StateEmpty title={messages.athletes.notFound} />; break;
    default: body = <Form athleteId={athleteId} options={state.data} startDate={startDate} onDate={setStartDate} onReload={() => { void options.reload(true); }} />;
  }
  return (
    <div className="space-y-4">
      <header className="space-y-1">
        <h1>{m.title}</h1>
        {athleteName && <p className="break-words font-medium">{m.createWorkout}{m.forAthlete(athleteName)}</p>}
        <p className="text-sm">{m.planHelp}</p>
      </header>
      {body}
    </div>
  );
}
