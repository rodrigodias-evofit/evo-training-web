'use client';
import { useState } from 'react';
import { apiBrowser } from '@/api/browser';
import type { operations } from '@/api/schema';
import { leaveSession } from '@/features/auth';
import { btnClass } from '@/features/shared';
import { messages } from '@/lib/messages.pt-BR';
import { isDay, type Filters } from './filters';

const m = messages.audit.csv;
type CsvQuery = operations['exportTeamAuditCsv']['parameters']['query'];

/** Filtros da tela com os nomes da rota 26. Sem as duas datas, não há pedido (o botão fica desligado). */
export function csvQuery(f: Filters): CsvQuery | null {
  if (!isDay(f.from) || !isDay(f.to)) return null;
  return { from: f.from, to: f.to, ...(f.actor ? { actorId: f.actor } : {}), ...(f.action ? { action: f.action } : {}) };
}

/** Nome do arquivo de `Content-Disposition`; se faltar ou vier estranho, usa o nome do contrato. */
export function csvFileName(disposition: string | null, from: string, to: string): string {
  const name = /filename="([A-Za-z0-9._-]{1,120})"/.exec(disposition ?? '')?.[1];
  return name && name.endsWith('.csv') ? name : `auditoria-${from}-${to}.csv`;
}

const apiMessage = (body: unknown): string | null => {
  const msg = (body as { error?: { message?: unknown } } | undefined)?.error?.message;
  return typeof msg === 'string' && msg.trim() !== '' ? msg : null;
};

/** Entrega o arquivo ao navegador. O conteúdo não vai para o console nem para a tela. */
function save(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.hidden = true;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

type Status = { s: 'idle' } | { s: 'busy' } | { s: 'done' } | { s: 'error'; text: string };

/** "Baixar CSV" (rota 26 pelo /bff): usa os filtros da tela. Erro de validação mostra a mensagem da API. */
export function AuditCsvButton({ filters }: { filters: Filters }) {
  const [status, setStatus] = useState<Status>({ s: 'idle' });
  const query = csvQuery(filters);
  const busy = status.s === 'busy';

  async function download() {
    if (!query || busy) return;
    setStatus({ s: 'busy' });
    try {
      const r = await apiBrowser.GET('/v1/audit/export.csv', { params: { query }, parseAs: 'blob' });
      if (r.response.status === 401) { leaveSession(r.error); return setStatus({ s: 'idle' }); }
      if (r.response.ok && r.data) {
        save(r.data as Blob, csvFileName(r.response.headers.get('content-disposition'), query.from, query.to));
        return setStatus({ s: 'done' });
      }
      const status = r.response.status;
      const text = status === 403 ? m.forbidden
        : status === 429 ? messages.errors.limited
          : (status === 400 || status === 422) ? (apiMessage(r.error) ?? m.failed)
            : m.failed;
      setStatus({ s: 'error', text });
    } catch {
      setStatus({ s: 'error', text: typeof navigator !== 'undefined' && navigator.onLine === false ? messages.errors.offline : m.failed });
    }
  }

  return (
    <div className="space-y-2">
      <button type="button" className={btnClass} disabled={!query || busy} aria-describedby={query ? undefined : 'audit-csv-help'}
        onClick={() => { void download(); }}>
        {busy ? m.downloading : m.button}
      </button>
      {!query && <p id="audit-csv-help" className="text-sm">{m.needDates}</p>}
      {status.s === 'done' && <p role="status" className="text-sm">{m.done}</p>}
      {status.s === 'error' && <p role="alert" className="text-sm font-medium text-red-800">{status.text}</p>}
    </div>
  );
}
