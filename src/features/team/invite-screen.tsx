'use client';
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { StateError, StateLoading, StateOffline } from '@/components/states';
import { messages } from '@/lib/messages.pt-BR';
import { Field } from './field';
import { takeFromAddress, type AcceptResult, type InviteActions, type InviteInfo } from './public-flow';
import { btnClass, errorClass, primaryClass } from './ui';

type View =
  | { s: 'loading' } | { s: 'none' } | { s: 'invalid' } | { s: 'error' } | { s: 'offline' } | { s: 'limited' }
  | { s: 'ready'; info: InviteInfo };

const m = messages;
type Errors = Partial<Record<'name' | 'password' | 'confirm' | 'docs' | 'email' | 'form', string>>;
const docKey = (d: { docKind: string; version: number }) => `${d.docKind}:${d.version}`;

function AthleteCode({ info, token }: { info: InviteInfo; token: string }) {
  const [note, setNote] = useState<string | null>(null);
  async function copy() {
    try {
      await navigator.clipboard.writeText(token);
      setNote(m.invite.copied);
    } catch {
      setNote(m.invite.copyFailed);
    }
  }
  return (
    <section aria-labelledby="athlete-title" className="space-y-4">
      <p className="text-sm">{m.invite.joining(info.teamName)}</p>
      <h2 id="athlete-title" className="text-lg font-semibold">{m.invite.athleteTitle}</h2>
      <p className="text-sm">{m.invite.athleteHelp}</p>
      <div>
        <p id="invite-code-label" className="text-sm font-medium">{m.invite.code}</p>
        <p aria-labelledby="invite-code-label" tabIndex={0} className="mt-1 select-all break-all rounded border border-gray-500 p-3 font-mono text-sm focus-visible:outline-2">{token}</p>
      </div>
      <button type="button" className={btnClass} onClick={() => { void copy(); }}>{m.form.copy}</button>
      {note && <p role="status" className="text-sm">{note}</p>}
    </section>
  );
}

function AcceptForm({ info, token, accept }: { info: InviteInfo; token: string; accept: InviteActions['accept'] }) {
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [checked, setChecked] = useState<Record<string, boolean>>({});
  const [errors, setErrors] = useState<Errors>({});
  const [busy, setBusy] = useState(false);

  function focusFirst(e: Errors) {
    const order: [keyof Errors, string][] = [['name', 'invite-name'], ['password', 'invite-password'], ['confirm', 'invite-confirm'], ['docs', 'invite-docs']];
    const hit = order.find(([k]) => e[k]);
    if (hit) setTimeout(() => document.getElementById(hit[1])?.focus(), 0);
  }
  const fromServer = (r: AcceptResult): Errors => {
    switch (r.reason) {
      case 'weak': return { password: m.errors.PASSWORD_WEAK };
      case 'email_in_use': return { email: m.errors.EMAIL_IN_USE };
      case 'invalid': return { form: m.invite.invalid };
      case 'age': return { form: m.invite.ageUnder18 };
      case 'limited': return { form: m.errors.limited };
      default: return { form: m.errors.generic };
    }
  };

  async function submit(ev: FormEvent) {
    ev.preventDefault();
    if (busy) return;
    const e: Errors = {};
    if (!name.trim()) e.name = m.invite.nameRequired;
    if (password.length < 10 || password.length > 128) e.password = m.form.passwordShort;
    if (confirm !== password) e.confirm = m.form.passwordMismatch;
    if (!info.documents.every((d) => checked[docKey(d)])) e.docs = m.invite.docsRequired;
    setErrors(e);
    if (Object.keys(e).length > 0) return focusFirst(e);
    setBusy(true);
    try {
      const r = await accept({ token, name: name.trim(), password, acceptedDocs: info.documents.map((d) => ({ docKind: d.docKind, version: d.version })) });
      if (r) { const se = fromServer(r); setErrors(se); focusFirst(se); }
    } catch {
      setErrors({ form: typeof navigator !== 'undefined' && navigator.onLine === false ? m.errors.offline : m.errors.generic });
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={(ev) => { void submit(ev); }} className="space-y-4" noValidate>
      <p className="text-sm">{m.invite.joining(info.teamName)}</p>
      <p id="invite-email" className="text-sm">{m.invite.emailLine}: <strong>{info.emailMasked}</strong></p>
      {errors.email && <p role="alert" aria-describedby="invite-email" className={errorClass}>{errors.email}</p>}
      {errors.form && <p role="alert" className={errorClass}>{errors.form}</p>}
      <Field id="invite-name" label={m.invite.name} name="name" autoComplete="name" required maxLength={120} value={name} error={errors.name} onChange={(e) => setName(e.target.value)} />
      <Field id="invite-password" label={m.form.password} name="password" type="password" autoComplete="new-password" required maxLength={128} value={password} error={errors.password} onChange={(e) => setPassword(e.target.value)} hint={m.form.passwordShort} />
      <Field id="invite-confirm" label={m.form.confirmPassword} name="confirm" type="password" autoComplete="new-password" required maxLength={128} value={confirm} error={errors.confirm} onChange={(e) => setConfirm(e.target.value)} />
      <fieldset id="invite-docs" tabIndex={-1} aria-describedby={errors.docs ? 'invite-docs-err' : undefined} className="space-y-4">
        <legend className="text-sm font-medium">{m.invite.docsTitle}</legend>
        {info.documents.map((d) => (
          <div key={docKey(d)} className="space-y-2">
            <h2 className="text-base font-semibold">{m.terms.kind[d.docKind]} <span className="text-sm font-normal">({m.terms.version(d.version)})</span></h2>
            <div tabIndex={0} role="region" aria-label={m.terms.kind[d.docKind]} className="max-h-48 overflow-y-auto whitespace-pre-wrap break-words rounded border border-gray-300 p-3 text-sm focus-visible:outline-2">{d.bodyPt}</div>
            <label className="flex min-h-11 items-center gap-3 text-sm font-medium">
              <input type="checkbox" className="size-6" checked={checked[docKey(d)] ?? false} onChange={(e) => setChecked((c) => ({ ...c, [docKey(d)]: e.target.checked }))} />
              {m.terms.accept}<span className="sr-only"> {m.terms.kind[d.docKind]}</span>
            </label>
          </div>
        ))}
        {errors.docs && <p id="invite-docs-err" role="alert" className={errorClass}>{errors.docs}</p>}
      </fieldset>
      <button type="submit" disabled={busy} className={`${primaryClass} w-full sm:w-auto`}>{busy ? m.invite.creating : m.invite.createAccount}</button>
    </form>
  );
}

export function InviteScreen({ inspect, accept }: InviteActions) {
  const [token, setToken] = useState<string | null>(null);
  const [view, setView] = useState<View>({ s: 'loading' });
  const started = useRef(false);

  const load = useCallback(async (t: string) => {
    setView({ s: 'loading' });
    try {
      const r = await inspect(t);
      if (r.ok) return setView({ s: 'ready', info: r.info });
      setView({ s: r.reason === 'invalid' ? 'invalid' : r.reason === 'limited' ? 'limited' : 'error' });
    } catch {
      setView({ s: typeof navigator !== 'undefined' && navigator.onLine === false ? 'offline' : 'error' });
    }
  }, [inspect]);

  const start = useCallback(async () => {
    const t = takeFromAddress('invite'); // primeiro de tudo: tira o código do endereço
    if (!t) return setView({ s: 'none' });
    setToken(t);
    await load(t);
  }, [load]);

  useEffect(() => {
    if (started.current) return; // o modo de desenvolvimento roda o efeito duas vezes; o endereço já foi limpo na primeira
    started.current = true;
    void start();
  }, [start]);

  const retry = token ? () => { void load(token); } : undefined;
  return (
    <>
      <h1 className="mb-6 text-2xl font-semibold">{m.invite.title}</h1>
      {view.s === 'loading' && <StateLoading />}
      {view.s === 'none' && <p role="status" className="text-sm">{m.invite.none}</p>}
      {view.s === 'invalid' && <p role="alert" className="text-sm font-medium text-red-800">{m.invite.invalid}</p>}
      {view.s === 'error' && <StateError onRetry={retry} />}
      {view.s === 'limited' && <StateError description={m.errors.limited} onRetry={retry} />}
      {view.s === 'offline' && <StateOffline />}
      {view.s === 'offline' && retry && <p className="text-center"><button type="button" className={btnClass} onClick={retry}>{m.state.retry}</button></p>}
      {view.s === 'ready' && token && (view.info.roles.athlete
        ? <AthleteCode info={view.info} token={token} />
        : <AcceptForm info={view.info} token={token} accept={accept} />)}
    </>
  );
}
