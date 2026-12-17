'use client';
import { useState } from 'react';
import { StateEmpty } from '@/components/states';
import { apiBrowser } from '@/api/browser';
import { LoadView, leaveSession, logoutAction, useLoad } from '@/features/auth';
import { formatDate, formatTime } from '@/lib/format';
import { messages } from '@/lib/messages.pt-BR';

type Device = { id: string; client: 'web' | 'mobile'; deviceLabel: string | null; lastUsedAt: string; current: boolean };

const btn = 'min-h-11 min-w-11 rounded border border-gray-500 px-4 py-2 focus-visible:outline-2 focus-visible:outline-offset-2 disabled:opacity-50';

export function Devices() {
  const { state, reload, slow } = useLoad(() => apiBrowser.GET('/v1/me/sessions'));
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  async function run(call: () => Promise<{ response: Response; error?: unknown }>) {
    setBusy(true);
    setFailed(false);
    try {
      const r = await call();
      if (r.response.status === 401) return leaveSession(r.error);
      if (!r.response.ok && r.response.status !== 404) setFailed(true);
      await reload(true);
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }
  const end = (d: Device) => {
    if (d.current) return void logoutAction(); // encerrar o aparelho atual é sair da conta
    return run(() => apiBrowser.DELETE('/v1/me/sessions/{sessionId}', { params: { path: { sessionId: d.id } } }));
  };

  return (
    <LoadView state={state} slow={slow} reload={() => { void reload(); }}>
      {(devices: Device[]) => {
        if (devices.length === 0) return <StateEmpty title={messages.security.empty} />;
        const others = devices.filter((d) => !d.current);
        return (
          <div className="space-y-4">
            {failed && <p role="alert" className="text-sm font-medium text-red-800">{messages.security.actionError}</p>}
            <ul className="space-y-3">
              {devices.map((d) => {
                const name = d.deviceLabel ?? messages.security.unnamed;
                return (
                  <li key={d.id} className="flex flex-col gap-3 rounded border border-gray-300 p-3 sm:flex-row sm:items-center sm:justify-between">
                    <div className="min-w-0">
                      <p className="break-words font-medium">
                        {name}
                        {d.current && <span className="ml-2 rounded bg-gray-200 px-2 py-0.5 text-xs font-semibold">{messages.security.thisDevice}</span>}
                      </p>
                      <p className="text-sm">
                        {messages.security.client[d.client]} · {messages.security.lastUse}: {formatDate(d.lastUsedAt)} {formatTime(d.lastUsedAt)}
                      </p>
                    </div>
                    <button type="button" className={btn} disabled={busy} aria-label={messages.security.endLabel(name)} onClick={() => { void end(d); }}>
                      {messages.security.end}
                    </button>
                  </li>
                );
              })}
            </ul>
            {others.length === 0 && <p role="status" className="text-sm">{messages.security.empty}</p>}
            {others.length > 0 && (
              <button type="button" className={btn} disabled={busy} onClick={() => { void run(() => apiBrowser.DELETE('/v1/me/sessions')); }}>
                {messages.security.endAll}
              </button>
            )}
          </div>
        );
      }}
    </LoadView>
  );
}
