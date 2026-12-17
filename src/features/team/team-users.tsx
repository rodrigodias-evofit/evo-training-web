'use client';
import { useState } from 'react';
import { StateEmpty } from '@/components/states';
import { apiBrowser } from '@/api/browser';
import type { components } from '@/api/schema';
import { LoadView } from '@/features/auth';
import { formatDate, formatTime } from '@/lib/format';
import { messages } from '@/lib/messages.pt-BR';
import { attempt, errorText } from './api-call';
import { btnClass } from './ui';
import { useCursorList } from './use-cursor-list';

type User = components['schemas']['TeamUserItem'];
type RoleFilter = 'admin' | 'coach' | 'athlete' | '';
type StatusFilter = 'active' | 'disabled' | '';
const m = messages.users;

const rolesText = (r: User['roles']) => (['admin', 'coach', 'athlete'] as const).filter((k) => r[k]).map((k) => m.role[k]).join(', ');
const lastLogin = (u: User) => (u.lastLoginAt ? `${formatDate(u.lastLoginAt)} ${formatTime(u.lastLoginAt)}` : m.never);
const select = 'mt-1 block min-h-11 w-full rounded border border-gray-500 bg-white px-3 py-2 focus-visible:outline-2 focus-visible:outline-offset-2';
const cell = 'max-sm:flex max-sm:items-start max-sm:justify-between max-sm:gap-3 before:font-medium before:content-[attr(data-label)] sm:before:hidden sm:px-3 sm:py-2';

function List({ role, status }: { role: RoleFilter; status: StatusFilter }) {
  const list = useCursorList<User>((cursor) => apiBrowser.GET('/v1/team/users', {
    params: { query: { ...(role ? { role } : {}), ...(status ? { status } : {}), ...(cursor ? { cursor } : {}), limit: 50 } },
  }));
  const [busyId, setBusyId] = useState<string | null>(null);
  const [failure, setFailure] = useState<string | null>(null);

  async function change(u: User, body: { roles?: { admin?: boolean; coach?: boolean }; status?: 'active' | 'disabled' }) {
    setBusyId(u.id);
    setFailure(null);
    const r = await attempt(() => apiBrowser.PATCH('/v1/team/users/{userId}', { params: { path: { userId: u.id } }, body }));
    setBusyId(null);
    if (r.ok) list.replaceItem(r.data);
    else setFailure(m.failed(u.name, errorText(r)));
  }

  const actions = (u: User) => {
    const off = busyId !== null;
    const btn = (label: string, body: Parameters<typeof change>[1]) => (
      <button type="button" className={btnClass} disabled={off} aria-label={m.actionLabel(label, u.name)} onClick={() => { void change(u, body); }}>{label}</button>
    );
    return (
      <div className="flex flex-wrap justify-end gap-2">
        {!u.roles.athlete && btn(u.roles.admin ? m.removeAdmin : m.makeAdmin, { roles: { admin: !u.roles.admin } })}
        {!u.roles.athlete && btn(u.roles.coach ? m.removeCoach : m.makeCoach, { roles: { coach: !u.roles.coach } })}
        {btn(u.status === 'active' ? m.disable : m.enable, { status: u.status === 'active' ? 'disabled' : 'active' })}
      </div>
    );
  };

  return (
    <LoadView state={list.state} slow={list.slow} reload={() => { void list.reload(); }}>
      {() => (
        <div className="space-y-4">
          {failure && <p role="alert" className="text-sm font-medium text-red-800">{failure}</p>}
          {list.items.length === 0 ? <StateEmpty title={m.empty} /> : (
            <table role="table" aria-label={m.list} className="w-full text-left text-sm max-sm:block">
              <thead role="rowgroup" className="max-sm:sr-only">
                <tr role="row" className="border-b border-gray-300">
                  {(['name', 'email', 'roles', 'status', 'lastLogin', 'actions'] as const).map((k) => <th key={k} role="columnheader" scope="col" className="px-3 py-2 font-semibold">{m.cols[k]}</th>)}
                </tr>
              </thead>
              <tbody role="rowgroup" className="max-sm:block">
                {list.items.map((u) => (
                  <tr key={u.id} role="row" className="border-b border-gray-300 max-sm:mb-3 max-sm:block max-sm:space-y-2 max-sm:rounded max-sm:border max-sm:p-3">
                    <td role="cell" data-label={m.cols.name} className={`${cell} break-words font-medium`}><span className="min-w-0 break-words">{u.name}</span></td>
                    <td role="cell" data-label={m.cols.email} className={cell}><span className="min-w-0 break-all">{u.email}</span></td>
                    <td role="cell" data-label={m.cols.roles} className={cell}><span>{rolesText(u.roles)}</span></td>
                    <td role="cell" data-label={m.cols.status} className={cell}><span>{m.status[u.status]}</span></td>
                    <td role="cell" data-label={m.cols.lastLogin} className={cell}><span>{lastLogin(u)}</span></td>
                    <td role="cell" className={`${cell} sm:text-right`}>{actions(u)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {list.moreFailed && <p role="alert" className="text-sm font-medium text-red-800">{m.loadMoreError}</p>}
          {list.hasMore && <button type="button" className={btnClass} disabled={list.loadingMore} onClick={() => { void list.loadMore(); }}>{m.loadMore}</button>}
        </div>
      )}
    </LoadView>
  );
}

export function TeamUsers() {
  const [role, setRole] = useState<RoleFilter>('');
  const [status, setStatus] = useState<StatusFilter>('');
  return (
    <div className="space-y-4">
      <form role="search" aria-label={m.filters} onSubmit={(e) => e.preventDefault()} className="grid gap-3 sm:max-w-md sm:grid-cols-2">
        <div>
          <label htmlFor="f-role" className="block text-sm font-medium">{m.filterRole}</label>
          <select id="f-role" className={select} value={role} onChange={(e) => setRole(e.target.value as RoleFilter)}>
            <option value="">{m.all}</option>
            {(['admin', 'coach', 'athlete'] as const).map((r) => <option key={r} value={r}>{m.role[r]}</option>)}
          </select>
        </div>
        <div>
          <label htmlFor="f-status" className="block text-sm font-medium">{m.filterStatus}</label>
          <select id="f-status" className={select} value={status} onChange={(e) => setStatus(e.target.value as StatusFilter)}>
            <option value="">{m.all}</option>
            {(['active', 'disabled'] as const).map((s) => <option key={s} value={s}>{m.status[s]}</option>)}
          </select>
        </div>
      </form>
      <List key={`${role}|${status}`} role={role} status={status} />
    </div>
  );
}
