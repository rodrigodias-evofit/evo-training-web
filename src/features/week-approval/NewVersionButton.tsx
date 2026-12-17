'use client';
import Link from 'next/link';
import { useMemo, useRef, useState } from 'react';
import { nav } from '@/features/auth';
import { btnClass } from '@/features/shared';
import { messages } from '@/lib/messages.pt-BR';
import { createNewVersion } from './api';
import { approvalErrorText } from './errors';
import { createKeyHolder, keepsKey } from './key-holder';

const m = messages.weekApproval;

/** "Criar nova versão" (rota 57): abre o rascunho copiado. Clique duplo e reenvio depois de falha usam a mesma Idempotency-Key. */
export function NewVersionButton({ versionId }: { versionId: string }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const holder = useMemo(() => createKeyHolder(), []);
  const inFlight = useRef(false);

  async function create() {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setError(null);
    setOpenId(null);
    const r = await createNewVersion(versionId, holder.keyFor({ versionId }));
    if (r.ok) { holder.done(); nav.goTo(`/weeks/${r.data.versionId}`); return; }
    if (!keepsKey(r)) holder.done();
    setError(approvalErrorText(r));
    setOpenId(r.code === 'WEEK_OPEN_VERSION_EXISTS' && typeof r.details.versionId === 'string' ? r.details.versionId : null);
    inFlight.current = false;
    setBusy(false);
  }

  return (
    <div className="space-y-2">
      <p className="text-sm">{m.newVersionHelp}</p>
      <button type="button" disabled={busy} onClick={() => { void create(); }} className={btnClass}>{busy ? m.newVersionWorking : m.newVersion}</button>
      <div role="status" aria-live="polite">{busy && m.newVersionWorking}</div>
      {error && <p role="alert" className="font-medium text-red-800">{error}</p>}
      {openId && <p><Link href={`/weeks/${openId}`} className="inline-flex min-h-11 items-center underline focus-visible:outline-2 focus-visible:outline-offset-2">{m.openVersion}</Link></p>}
    </div>
  );
}
