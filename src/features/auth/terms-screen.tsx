'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { StateEmpty } from '@/components/states';
import { apiBrowser } from '@/api/browser';
import { messages } from '@/lib/messages.pt-BR';
import { LoadView } from './load-view';
import { leaveSession, useLoad } from './load-state';

type Doc = { docKind: 'terms' | 'privacy'; version: number; bodyPt: string; accepted: boolean };

function Pending({ docs, onStale }: { docs: Doc[]; onStale: () => void }) {
  const router = useRouter();
  const [checked, setChecked] = useState<Record<string, boolean>>({});
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<'save' | null>(null);
  const key = (d: Doc) => `${d.docKind}:${d.version}`;
  const all = docs.every((d) => checked[key(d)]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!all || busy) return;
    setBusy(true);
    setFailed(null);
    try {
      for (const d of docs) {
        const r = await apiBrowser.POST('/v1/me/terms-acceptances', { body: { docKind: d.docKind, version: d.version } });
        if (r.response.ok) continue;
        if (r.response.status === 401) return leaveSession(r.error);
        if (r.response.status === 422) return onStale();
        setFailed('save');
        return;
      }
      router.push('/athletes');
      router.refresh();
    } catch {
      setFailed('save');
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-6" noValidate>
      {failed && <p role="alert" className="text-sm font-medium text-red-800">{messages.terms.saveError}</p>}
      {docs.map((d) => (
        <section key={key(d)} aria-labelledby={`t-${d.docKind}`} className="space-y-2">
          <h2 id={`t-${d.docKind}`} className="text-lg font-semibold">
            {messages.terms.kind[d.docKind]} <span className="text-sm font-normal">({messages.terms.version(d.version)})</span>
          </h2>
          <div tabIndex={0} role="region" aria-label={messages.terms.kind[d.docKind]} className="max-h-64 overflow-y-auto whitespace-pre-wrap break-words rounded border border-gray-300 p-3 text-sm focus-visible:outline-2">
            {d.bodyPt}
          </div>
          <label className="flex min-h-11 items-center gap-3 text-sm font-medium">
            <input type="checkbox" className="size-6" checked={checked[key(d)] ?? false}
              onChange={(e) => setChecked((c) => ({ ...c, [key(d)]: e.target.checked }))} />
            {messages.terms.accept}<span className="sr-only"> {messages.terms.kind[d.docKind]}</span>
          </label>
        </section>
      ))}
      <button type="submit" disabled={!all || busy} className="min-h-11 min-w-11 w-full rounded bg-[var(--accent)] px-4 py-2 text-[var(--accent-fg)] disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 sm:w-auto">
        {busy ? messages.terms.saving : messages.terms.continue}
      </button>
    </form>
  );
}

export function TermsScreen() {
  const { state, reload, slow } = useLoad(() => apiBrowser.GET('/v1/me/terms'));
  const [stale, setStale] = useState(false);
  const onStale = () => { setStale(true); void reload(true); };
  return (
    <LoadView state={state} slow={slow} reload={() => { void reload(); }}>
      {(data) => {
        const pending = data.documents.filter((d) => !d.accepted);
        if (pending.length === 0) {
          return (
            <>
              <StateEmpty title={messages.terms.done} />
              <p className="text-center"><Link href="/athletes" className="inline-flex min-h-11 min-w-11 items-center rounded border border-gray-500 px-4 py-2 focus-visible:outline-2">{messages.terms.goOn}</Link></p>
            </>
          );
        }
        return (
          <>
            <p className="mb-4 text-sm">{stale ? messages.terms.stale : messages.terms.intro}</p>
            <Pending docs={pending} onStale={onStale} />
          </>
        );
      }}
    </LoadView>
  );
}
