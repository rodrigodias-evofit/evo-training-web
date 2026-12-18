'use client';
import { useRef, useState, type FormEvent } from 'react';
import { StateEmpty } from '@/components/states';
import { apiBrowser } from '@/api/browser';
import type { components } from '@/api/schema';
import { LoadView, useLoad } from '@/features/auth';
import { formatDate, formatTime } from '@/lib/format';
import { messages } from '@/lib/messages.pt-BR';
import { createKeyHolder } from './idempotency';
import { attempt, cellClass, errorText, Field, btnClass, errorClass, primaryClass, useCursorList } from '@/features/shared';

type Invite = components['schemas']['InviteItem'];
type Roles = components['schemas']['Roles'];
type StateFilter = Invite['state'] | '';
const m = messages.invites;
const roleName = messages.users.role;
const select = 'mt-1 block min-h-11 w-full rounded border border-gray-500 bg-white px-3 py-2 focus-visible:outline-2 focus-visible:outline-offset-2';
const rolesText = (r: Roles) => (['admin', 'coach', 'athlete'] as const).filter((k) => r[k]).map((k) => roleName[k]).join(', ');

/** Convite novo. A Idempotency-Key muda quando a pessoa muda os dados e se repete quando a rede falha. */
function CreateForm({ onCreated }: { onCreated: () => void }) {
  const [holder] = useState(() => createKeyHolder());
  const [email, setEmail] = useState('');
  const [roles, setRoles] = useState<Roles>({ admin: false, coach: true, athlete: false });
  const [coachId, setCoachId] = useState('');
  const [adult, setAdult] = useState(false); // convite de aluno: quem convida confirma 18 anos ou mais
  const [errors, setErrors] = useState<{ email?: string; roles?: string; adult?: string; form?: string }>({});
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const coaches = useLoad(() => apiBrowser.GET('/v1/team/users', { params: { query: { role: 'coach', status: 'active', limit: 100 } } }));
  const coachItems = coaches.state.status === 'ready' ? coaches.state.data.items : [];

  const toggle = (k: keyof Roles, on: boolean) => {
    setNote(null);
    if (k === 'athlete') setRoles(on ? { admin: false, coach: false, athlete: true } : { ...roles, athlete: false });
    else setRoles({ ...roles, [k]: on, athlete: on ? false : roles.athlete });
    if (k !== 'athlete' || !on) { setCoachId(''); setAdult(false); }
  };

  async function submit(ev: FormEvent) {
    ev.preventDefault();
    if (busy) return;
    setNote(null);
    const e: typeof errors = {};
    const value = email.trim().toLowerCase();
    if (!value) e.email = messages.form.required;
    else if (!/^[^\s@]+@[^\s@]+$/.test(value)) e.email = messages.form.emailInvalid;
    if (!roles.admin && !roles.coach && !roles.athlete) e.roles = m.rolesRequired;
    if (roles.athlete && !adult) e.adult = m.adultRequired;
    setErrors(e);
    if (e.email || e.roles || e.adult) { document.getElementById(e.email ? 'invite-email' : e.roles ? 'invite-roles' : 'invite-adult')?.focus(); return; }
    const body = { email: value, roles, ...(roles.athlete && coachId ? { coachId } : {}), ...(roles.athlete ? { adultConfirmed: true } : {}) };
    const key = holder.keyFor(body); // mesma chave se os dados não mudaram desde a última tentativa
    setBusy(true);
    const r = await attempt(() => apiBrowser.POST('/v1/team/invites', { params: { header: { 'Idempotency-Key': key } }, body }));
    setBusy(false);
    if (r.ok) {
      holder.done();
      setErrors({}); setEmail(''); setCoachId(''); setAdult(false);
      setNote(m.sentOk);
      onCreated();
      return;
    }
    if (r.code === 'MAIL_FAILED') { holder.done(); onCreated(); } // o convite ficou gravado: a lista mostra e "Reenviar" tenta de novo
    if (r.code === 'EMAIL_IN_USE') setErrors({ email: messages.errors.EMAIL_IN_USE });
    else if (r.status === 422 && r.code === 'VALIDATION_FAILED' && roles.athlete) setErrors({ adult: m.adultRequired }); // adult_confirmation_required
    else setErrors({ form: errorText(r) });
  }

  return (
    <form onSubmit={(ev) => { void submit(ev); }} aria-labelledby="invite-new-title" className="max-w-md space-y-4 rounded border border-gray-300 p-4" noValidate>
      <h2 id="invite-new-title" className="text-lg font-semibold">{m.newTitle}</h2>
      {errors.form && <p role="alert" className={errorClass}>{errors.form}</p>}
      <Field id="invite-email" label={m.email} name="email" type="email" autoComplete="off" required maxLength={254} value={email} error={errors.email}
        onChange={(e) => { setEmail(e.target.value); setNote(null); }} />
      <fieldset id="invite-roles" tabIndex={-1} aria-describedby={errors.roles ? 'invite-roles-err' : undefined}>
        <legend className="text-sm font-medium">{m.roles}</legend>
        {(['admin', 'coach', 'athlete'] as const).map((k) => (
          <label key={k} className="flex min-h-11 items-center gap-3 text-sm">
            <input type="checkbox" className="size-6" checked={roles[k]} onChange={(e) => toggle(k, e.target.checked)} />
            {roleName[k]}
          </label>
        ))}
        {errors.roles && <p id="invite-roles-err" role="alert" className={errorClass}>{errors.roles}</p>}
      </fieldset>
      {roles.athlete && (
        <div>
          <label htmlFor="invite-coach" className="block text-sm font-medium">{m.coach} {messages.form.optional}</label>
          <select id="invite-coach" className={select} value={coachId} onChange={(e) => setCoachId(e.target.value)}>
            <option value="">{m.noCoach}</option>
            {coachItems.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </div>
      )}
      {roles.athlete && (
        <div>
          <label className="flex min-h-11 items-center gap-3 text-sm">
            <input id="invite-adult" type="checkbox" className="size-6" required checked={adult} aria-invalid={errors.adult ? true : undefined}
              aria-describedby={errors.adult ? 'invite-adult-err' : undefined}
              onChange={(e) => { setAdult(e.target.checked); setNote(null); if (e.target.checked) setErrors({ ...errors, adult: undefined }); }} />
            {m.adult}
          </label>
          {errors.adult && <p id="invite-adult-err" role="alert" className={errorClass}>{errors.adult}</p>}
        </div>
      )}
      <button type="submit" disabled={busy} className={`${primaryClass} w-full sm:w-auto`}>{busy ? m.sending : m.send}</button>
      {note && <p role="status" className="text-sm font-medium">{note}</p>}
    </form>
  );
}

function List({ state }: { state: StateFilter }) {
  const list = useCursorList<Invite>((cursor) => apiBrowser.GET('/v1/team/invites', {
    params: { query: { ...(state ? { state } : {}), ...(cursor ? { cursor } : {}), limit: 50 } },
  }));
  const holders = useRef(new Map<string, ReturnType<typeof createKeyHolder>>()).current; // uma chave por convite reenviado
  const [busyId, setBusyId] = useState<string | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);

  async function resend(i: Invite) {
    const holder = holders.get(i.id) ?? createKeyHolder();
    holders.set(i.id, holder);
    const key = holder.keyFor({ inviteId: i.id });
    setBusyId(i.id); setFailure(null); setNote(null);
    const r = await attempt(() => apiBrowser.POST('/v1/team/invites/{inviteId}/resend', { params: { path: { inviteId: i.id }, header: { 'Idempotency-Key': key } } }));
    setBusyId(null);
    if (r.ok || r.code === 'MAIL_FAILED') { holder.done(); holders.delete(i.id); await list.reload(true); }
    if (r.ok) setNote(m.resent);
    else if (r.status === 422 && r.code === 'VALIDATION_FAILED') setFailure(`${i.email}: ${m.resendNeedsAdult}`); // convite de aluno antigo, sem a confirmação de idade
    else setFailure(`${i.email}: ${errorText(r)}`);
  }
  async function revoke(i: Invite) {
    setBusyId(i.id); setFailure(null); setNote(null);
    const r = await attempt(() => apiBrowser.DELETE('/v1/team/invites/{inviteId}', { params: { path: { inviteId: i.id } } }), undefined);
    setBusyId(null);
    if (r.ok) { setNote(m.revoked); await list.reload(true); } else setFailure(`${i.email}: ${errorText(r)}`);
  }

  const actions = (i: Invite) => {
    const off = busyId !== null;
    return (
      <div className="flex flex-wrap justify-end gap-2">
        {i.state !== 'used' && <button type="button" className={btnClass} disabled={off} aria-label={m.actionLabel(m.resend, i.email)} onClick={() => { void resend(i); }}>{m.resend}</button>}
        {i.state === 'open' && <button type="button" className={btnClass} disabled={off} aria-label={m.actionLabel(m.revoke, i.email)} onClick={() => { void revoke(i); }}>{m.revoke}</button>}
      </div>
    );
  };

  return (
    <LoadView state={list.state} slow={list.slow} reload={() => { void list.reload(); }}>
      {() => (
        <div className="space-y-4">
          {failure && <p role="alert" className="text-sm font-medium text-red-800">{failure}</p>}
          {note && <p role="status" className="text-sm font-medium">{note}</p>}
          {list.items.length === 0 ? <StateEmpty title={m.empty} /> : (
            <table role="table" aria-label={m.listLabel} className="w-full text-left text-sm max-sm:block">
              <thead role="rowgroup" className="max-sm:sr-only">
                <tr role="row" className="border-b border-gray-300">
                  {(['email', 'roles', 'state', 'expires', 'actions'] as const).map((k) => <th key={k} role="columnheader" scope="col" className="px-3 py-2 font-semibold">{m.cols[k]}</th>)}
                </tr>
              </thead>
              <tbody role="rowgroup" className="max-sm:block">
                {list.items.map((i) => (
                  <tr key={i.id} role="row" className="border-b border-gray-300 max-sm:mb-3 max-sm:block max-sm:space-y-2 max-sm:rounded max-sm:border max-sm:p-3">
                    <td role="cell" data-label={m.cols.email} className={cellClass}><span className="min-w-0 break-all">{i.email}</span></td>
                    <td role="cell" data-label={m.cols.roles} className={cellClass}><span>{rolesText(i.roles)}</span></td>
                    <td role="cell" data-label={m.cols.state} className={cellClass}><span>{m.state[i.state]}</span></td>
                    <td role="cell" data-label={m.cols.expires} className={cellClass}><span>{formatDate(i.expiresAt)} {formatTime(i.expiresAt)}</span></td>
                    <td role="cell" className={`${cellClass} sm:text-right`}>{actions(i)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {list.moreFailed && <p role="alert" className="text-sm font-medium text-red-800">{messages.users.loadMoreError}</p>}
          {list.hasMore && <button type="button" className={btnClass} disabled={list.loadingMore} onClick={() => { void list.loadMore(); }}>{messages.users.loadMore}</button>}
        </div>
      )}
    </LoadView>
  );
}

export function TeamInvites() {
  const [filter, setFilter] = useState<StateFilter>('');
  const [version, setVersion] = useState(0); // convite novo recarrega a lista
  return (
    <div className="space-y-6">
      <CreateForm onCreated={() => setVersion((v) => v + 1)} />
      <div className="max-w-xs">
        <label htmlFor="f-state" className="block text-sm font-medium">{m.filterState}</label>
        <select id="f-state" className={select} value={filter} onChange={(e) => setFilter(e.target.value as StateFilter)}>
          <option value="">{messages.users.all}</option>
          {(['open', 'used', 'revoked', 'expired'] as const).map((s) => <option key={s} value={s}>{m.state[s]}</option>)}
        </select>
      </div>
      <List key={`${filter}|${version}`} state={filter} />
    </div>
  );
}
