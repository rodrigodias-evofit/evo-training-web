'use client';
import { LoadView, nav, type Loaded } from '@/features/auth';
import { btnClass, errorClass, primaryClass } from '@/features/shared';
import { messages } from '@/lib/messages.pt-BR';
import { pdfDownloadUrl, type PdfMeta } from './api';
import { useNewVersion, usePdfMeta, useRequestPdf, type ActionResult } from './hooks';
import { QaProblems } from './QaProblems';

const m = messages.weekPdf;
const failText = (f: Extract<ActionResult, { ok: false }>, fallback: string) =>
  f.offline ? (messages.errors.offline) : (f.code && m.errors[f.code]) || (f.status === 429 ? messages.errors.limited : fallback);

function Body({ versionId, meta, slowWait, reload, ownNewVersion }: { versionId: string; meta: PdfMeta; slowWait: boolean; reload: (quiet?: boolean) => Promise<void>; ownNewVersion: boolean }) {
  const ask = useRequestPdf(versionId, () => { void reload(true); });
  const fresh = useNewVersion(versionId, (id) => nav.goTo(`/weeks/${id}`));
  const requestBtn = (label: string, primary: boolean) => (
    <button type="button" className={primary ? primaryClass : btnClass} disabled={ask.busy} onClick={() => { void ask.run(); }}>{ask.busy ? m.requesting : label}</button>
  );
  const askError = ask.failure && <p role="alert" className={errorClass}>{failText(ask.failure, m.requestError)}</p>;

  switch (meta.status) {
    case 'none':
      return <div className="space-y-3"><p>{m.none}</p>{requestBtn(m.request, true)}{askError}</div>;
    case 'pending':
    case 'rendering':
      return (
        <div role="status" className="space-y-2">
          <p>{m.working}</p>
          {slowWait && <p className="text-sm">{m.slow}</p>}
        </div>
      );
    case 'ready':
      return (
        <div className="space-y-3">
          <p className="break-words font-medium">{m.ready(meta.fileName ?? '', meta.pages)}</p>
          <div className="flex flex-wrap gap-2">
            <a href={pdfDownloadUrl(versionId)} download={meta.fileName ?? true} className={`${primaryClass} inline-flex items-center`}>{m.download}</a>
            {requestBtn(m.again, false)}
          </div>
          {askError}
        </div>
      );
    case 'qa_failed':
      return (
        <div className="space-y-3">
          <p role="alert" className="font-medium">{m.qaFailed}</p>
          <QaProblems problems={meta.problems} />
          <p>{m.keepsPublished}</p>
          {ownNewVersion ? (
            <>
              <button type="button" className={primaryClass} disabled={fresh.busy} onClick={() => { void fresh.run(); }}>{fresh.busy ? m.creating : m.newVersion}</button>
              {fresh.failure && <p role="alert" className={errorClass}>{failText(fresh.failure, m.newVersionError)}</p>}
            </>
          ) : <p>{m.useNewVersion}</p>}
        </div>
      );
    default:
      return <div className="space-y-3"><p role="alert">{m.failed}</p>{requestBtn(m.again, true)}{askError}</div>;
  }
}

/**
 * Painel do PDF da semana publicada. O treinador pede, acompanha, baixa o arquivo ou corrige quando a checagem de qualidade reprova.
 * `ownNewVersion={false}`: a página já mostra "Criar nova versão"; o painel só orienta, sem um segundo botão igual (L-115).
 */
export function PdfPanel({ versionId, ownNewVersion = true }: { versionId: string; ownNewVersion?: boolean }) {
  const { state, slow, reload, slowWait } = usePdfMeta(versionId);
  const view: Loaded<PdfMeta> = state.status === 'ready' ? state : state.status === 'notFound' ? { status: 'error' } : state.status === 'loading' ? { status: 'loading' } : { status: state.status };
  return (
    <section aria-labelledby="week-pdf-title" className="space-y-3 rounded border border-gray-300 p-4">
      <h2 id="week-pdf-title" className="text-lg font-semibold">{m.title}</h2>
      <LoadView state={view} slow={slow} reload={() => { void reload(); }}>
        {(meta) => <Body versionId={versionId} meta={meta} slowWait={slowWait} reload={reload} ownNewVersion={ownNewVersion} />}
      </LoadView>
    </section>
  );
}
