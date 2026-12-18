'use client';
import { useEffect, useRef, useState } from 'react';
import { apiBrowser } from '@/api/browser';
import type { components } from '@/api/schema';
import { useSlowLoading } from '@/components/states/use-slow-loading';
import { LoadView, type Loaded } from '@/features/auth';
import { attempt, btnClass, errorClass, primaryClass, useDetail } from '@/features/shared';
import { POLL_MS, QaProblems, SLOW_PDF_MS } from '@/features/week-pdf';
import { messages } from '@/lib/messages.pt-BR';

const m = messages.wodPdf;
export type WodPdfMeta = components['schemas']['WodPdfMeta'];

/** Rota 81 com meta=1: sempre 200 com o estado, também sem artefato (`none`). */
async function fetchMeta(wodId: string): Promise<{ data?: WodPdfMeta; error?: unknown; response: Response }> {
  const r = await apiBrowser.GET('/v1/wods/{wodId}/pdf', { params: { path: { wodId }, query: { meta: '1' } } });
  return { data: r.data as WodPdfMeta | undefined, error: r.error, response: r.response }; // com meta=1 a resposta é sempre JSON
}

/** Rota 82: pede o PDF de novo. A mesma chave não duplica o pedido. */
const requestWodPdf = (wodId: string, key: string) =>
  apiBrowser.POST('/v1/wods/{wodId}/pdf', { params: { path: { wodId }, header: { 'Idempotency-Key': key } }, body: {} });

/** Endereço do arquivo no intermediário (/bff troca para /v1 da API e repassa `content-disposition`). */
export const wodPdfUrl = (wodId: string) => `/bff/wods/${wodId}/pdf`;

const isWorking = (s: WodPdfMeta['status'] | undefined) => s === 'pending' || s === 'rendering';

/** Estado do PDF do WOD. Consulta a cada 3 s só enquanto o servidor trabalha, como o PDF da semana. */
function useWodPdfMeta(wodId: string) {
  const detail = useDetail(() => fetchMeta(wodId));
  const { state, reload } = detail;
  const working = state.status === 'ready' && isWorking(state.data.status);
  useEffect(() => {
    if (!working) return;
    const id = setInterval(() => { void reload(true); }, POLL_MS);
    return () => clearInterval(id);
  }, [working, reload]);
  const slowWait = useSlowLoading(working, SLOW_PDF_MS);
  return { ...detail, slowWait };
}

/** "Regerar" (rota 82). A chave fica igual enquanto a rede falha e troca depois de uma resposta final. */
function useRegenerate(wodId: string, onDone: () => void) {
  const key = useRef<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  async function run() {
    if (busy) return;
    setBusy(true); setFailure(null);
    const r = await attempt(() => requestWodPdf(wodId, (key.current ??= crypto.randomUUID())));
    setBusy(false);
    if (r.ok) { key.current = null; onDone(); return; }
    if (r.status !== 0 && r.status !== 429 && r.status !== 500) key.current = null;
    setFailure(r.offline ? messages.errors.offline : (r.code && m.errors[r.code]) || (r.status === 429 ? messages.errors.limited : m.requestError));
  }
  return { run, busy, failure };
}

function Body({ wodId, meta, slowWait, reload }: { wodId: string; meta: WodPdfMeta; slowWait: boolean; reload: (quiet?: boolean) => Promise<void> }) {
  const again = useRegenerate(wodId, () => { void reload(true); });
  const regen = (label: string, primary: boolean) => (
    <button type="button" className={primary ? primaryClass : btnClass} disabled={again.busy} onClick={() => { void again.run(); }}>{again.busy ? m.requesting : label}</button>
  );
  const failure = again.failure && <p role="alert" className={errorClass}>{again.failure}</p>;
  switch (meta.status) {
    case 'none':
      return <div className="space-y-3"><p>{m.none}</p>{regen(m.request, true)}{failure}</div>;
    case 'pending':
    case 'rendering':
      return (
        <div className="space-y-3">
          <div role="status" className="space-y-2"><p>{m.working}</p>{slowWait && <p className="text-sm">{m.slow}</p>}</div>
          {regen(m.regenerate, false)}{failure}
        </div>
      );
    case 'ready':
      return (
        <div className="space-y-3">
          <p className="break-words font-medium">{m.ready(meta.fileName ?? '')}</p>
          <a href={wodPdfUrl(wodId)} download={meta.fileName ?? true} className={`${primaryClass} inline-flex items-center`}>{m.download}</a>
        </div>
      );
    case 'qa_failed':
      return (
        <div className="space-y-3">
          <p role="alert" className="font-medium">{m.qaFailed}</p>
          <QaProblems problems={meta.problems} />
          <p>{m.keepsPublished}</p>
          {regen(m.regenerate, false)}{failure}
        </div>
      );
    default:
      return <div className="space-y-3"><p role="alert">{m.failed}</p>{regen(m.regenerate, true)}{failure}</div>;
  }
}

/**
 * Painel do PDF do WOD publicado: estado do artefato, "Baixar" só quando está pronto e "Regerar" nos outros estados.
 * Em `qa_failed` mostra a sugestão que a API manda para o WOD; o WOD tem uma página só e nunca se divide em partes.
 */
export function WodPdfPanel({ wodId }: { wodId: string }) {
  const { state, slow, reload, slowWait } = useWodPdfMeta(wodId);
  const view: Loaded<WodPdfMeta> = state.status === 'ready' ? state : state.status === 'notFound' ? { status: 'error' } : state.status === 'loading' ? { status: 'loading' } : { status: state.status };
  return (
    <section aria-labelledby="wod-pdf-title" className="space-y-3 rounded border border-gray-300 p-4">
      <h2 id="wod-pdf-title" className="text-lg font-semibold">{m.title}</h2>
      <LoadView state={view} slow={slow} reload={() => { void reload(); }}>
        {(meta) => <Body wodId={wodId} meta={meta} slowWait={slowWait} reload={reload} />}
      </LoadView>
    </section>
  );
}
