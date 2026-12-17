'use client';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { messages } from '@/lib/messages.pt-BR';
import { Field } from './field';
import { takeFromAddress, type ResetActions } from './public-flow';
import { btnClass, errorClass, primaryClass } from './ui';

const m = messages;
type Mode = 'init' | 'request' | 'sent' | 'confirm' | 'done' | 'invalid';
const failText = (reason: string) => (reason === 'limited' ? m.errors.limited : m.errors.generic);
const offlineNow = () => typeof navigator !== 'undefined' && navigator.onLine === false;

function RequestForm({ request, onSent }: { request: ResetActions['request']; onSent: () => void }) {
  const [email, setEmail] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  async function submit(ev: FormEvent) {
    ev.preventDefault();
    if (busy) return;
    setFormError(null);
    const value = email.trim();
    if (!value || !value.includes('@')) {
      setError(value ? m.form.emailInvalid : m.form.required);
      document.getElementById('reset-email')?.focus();
      return;
    }
    setError(null);
    setBusy(true);
    try {
      const r = await request(value);
      if (r.ok) return onSent(); // mesma resposta com e sem cadastro
      setFormError(r.reason === 'validation' ? m.form.emailInvalid : failText(r.reason));
    } catch {
      setFormError(offlineNow() ? m.errors.offline : m.errors.generic);
    } finally {
      setBusy(false);
    }
  }
  return (
    <form onSubmit={(ev) => { void submit(ev); }} className="space-y-4" noValidate>
      <p className="text-sm">{m.reset.intro}</p>
      {formError && <p role="alert" className={errorClass}>{formError}</p>}
      <Field id="reset-email" label={m.form.email} name="email" type="email" autoComplete="username" required maxLength={254} value={email} error={error} onChange={(e) => setEmail(e.target.value)} />
      <button type="submit" disabled={busy} className={`${primaryClass} w-full sm:w-auto`}>{busy ? m.reset.sending : m.reset.send}</button>
    </form>
  );
}

function ConfirmForm({ token, confirm, onDone, onInvalid }: { token: string; confirm: ResetActions['confirm']; onDone: () => void; onInvalid: () => void }) {
  const [password, setPassword] = useState('');
  const [again, setAgain] = useState('');
  const [errors, setErrors] = useState<{ password?: string; again?: string; form?: string }>({});
  const [busy, setBusy] = useState(false);
  async function submit(ev: FormEvent) {
    ev.preventDefault();
    if (busy) return;
    const e: typeof errors = {};
    if (password.length < 10 || password.length > 128) e.password = m.form.passwordShort;
    if (again !== password) e.again = m.form.passwordMismatch;
    setErrors(e);
    if (e.password || e.again) { document.getElementById(e.password ? 'reset-password' : 'reset-again')?.focus(); return; }
    setBusy(true);
    try {
      const r = await confirm(token, password);
      if (r.ok) return onDone();
      if (r.reason === 'invalid') return onInvalid();
      if (r.reason === 'weak') { setErrors({ password: m.errors.PASSWORD_WEAK }); document.getElementById('reset-password')?.focus(); return; }
      setErrors({ form: failText(r.reason) });
    } catch {
      setErrors({ form: offlineNow() ? m.errors.offline : m.errors.generic });
    } finally {
      setBusy(false);
    }
  }
  return (
    <form onSubmit={(ev) => { void submit(ev); }} className="space-y-4" noValidate>
      {errors.form && <p role="alert" className={errorClass}>{errors.form}</p>}
      <Field id="reset-password" label={m.reset.newPassword} name="password" type="password" autoComplete="new-password" required maxLength={128} value={password} error={errors.password} onChange={(e) => setPassword(e.target.value)} hint={m.form.passwordShort} />
      <Field id="reset-again" label={m.form.confirmPassword} name="confirm" type="password" autoComplete="new-password" required maxLength={128} value={again} error={errors.again} onChange={(e) => setAgain(e.target.value)} />
      <button type="submit" disabled={busy} className={`${primaryClass} w-full sm:w-auto`}>{busy ? m.form.saving : m.reset.save}</button>
    </form>
  );
}

export function ResetScreen({ request, confirm }: ResetActions) {
  const [mode, setMode] = useState<Mode>('init');
  const [token, setToken] = useState<string | null>(null);
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    const t = takeFromAddress('reset'); // primeiro de tudo: tira o código do endereço
    setToken(t);
    setMode(t ? 'confirm' : 'request');
  }, []);

  return (
    <>
      <h1 className="mb-6 text-2xl font-semibold">{mode === 'confirm' || mode === 'done' ? m.reset.newTitle : m.reset.title}</h1>
      {mode === 'init' && <p role="status" className="text-sm">{m.state.loading}</p>}
      {mode === 'request' && <RequestForm request={request} onSent={() => setMode('sent')} />}
      {mode === 'sent' && <p role="status" className="text-sm font-medium">{m.reset.sent}</p>}
      {mode === 'confirm' && token && <ConfirmForm token={token} confirm={confirm} onDone={() => { setToken(null); setMode('done'); }} onInvalid={() => { setToken(null); setMode('invalid'); }} />}
      {mode === 'invalid' && (
        <div className="space-y-4">
          <p role="alert" className="text-sm font-medium text-red-800">{m.reset.invalid}</p>
          <button type="button" className={btnClass} onClick={() => setMode('request')}>{m.reset.askNew}</button>
        </div>
      )}
      {mode === 'done' && (
        <div className="space-y-4">
          <p role="status" className="text-sm font-medium">{m.reset.done}</p>
          <a href="/login" className={`${btnClass} inline-flex items-center`}>{m.reset.goLogin}</a>
        </div>
      )}
    </>
  );
}
