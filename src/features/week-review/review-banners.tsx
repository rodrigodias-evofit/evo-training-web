'use client';
import { useState } from 'react';
import { btnClass, primaryClass } from '@/features/shared';
import { messages } from '@/lib/messages.pt-BR';
import type { Notice } from './hooks';
import type { Stored } from './draft-store';
import type { Validation, WeekVersion } from './types';

const m = messages.weekReview;

/** Avisos de topo: leitura apenas, IA montando, IA que falhou, cópia no aparelho e o resultado da última ação. */
export function StatusBanners({ version, generating, notice, restorable, onRestore, onDrop }: {
  version: WeekVersion; generating: boolean; notice: Notice | null; restorable: Stored | null; onRestore: () => void; onDrop: () => void;
}) {
  const failed = version.generation?.status === 'failed';
  return (
    <div className="space-y-3">
      {version.state === 'published' && <p role="status" className="rounded border border-gray-600 p-3">{m.readOnlyPublished}</p>}
      {version.state === 'archived' && <p role="status" className="rounded border border-gray-600 p-3">{m.readOnlyArchived}</p>}
      {generating && (
        <div role="status" className="rounded border-2 border-blue-800 p-3">
          <p className="font-semibold">{m.generating}</p>
          <p className="text-sm">{m.generatingHelp}</p>
        </div>
      )}
      {failed && <p role="alert" className="rounded border-2 border-amber-800 p-3">{m.generationFailed}</p>}
      {restorable && (
        <div role="alert" className="space-y-2 rounded border-2 border-amber-800 p-3">
          <p className="font-semibold">{m.restoreTitle}</p>
          <p className="text-sm">{m.restoreHelp}</p>
          <div className="flex flex-wrap gap-2">
            <button type="button" className={primaryClass} onClick={onRestore}>{m.restore}</button>
            <button type="button" className={btnClass} onClick={onDrop}>{m.restoreDrop}</button>
          </div>
        </div>
      )}
      {notice && <p role={notice.kind === 'error' ? 'alert' : 'status'} className={`rounded border-2 p-3 ${notice.kind === 'error' ? 'border-red-800 text-red-900' : 'border-green-800'}`}>{notice.text}</p>}
    </div>
  );
}

/** Barra de baixo: salvar, descartar e o link da aprovação, que só abre conforme a validação que a API devolveu. */
export function SaveBar({ versionId, validation, validationReady, dirty, busy, generating, readOnly, onSave, onDiscard }: {
  versionId: string; validation: Validation | null; validationReady: boolean; dirty: boolean; busy: boolean; generating: boolean; readOnly: boolean;
  onSave: () => void; onDiscard: () => void;
}) {
  const [asking, setAsking] = useState(false);
  const why = dirty ? m.approveWhy.dirty : generating ? m.approveWhy.generating : !validation || !validationReady ? m.approveWhy.loading
    : validation.errors.length > 0 ? m.approveWhy.errors : validation.pendingChangeCount > 0 ? m.approveWhy.pending : null;
  if (readOnly) return null;
  return (
    <div className="sticky bottom-0 space-y-2 border-t-2 border-gray-400 bg-white py-3">
      {dirty && <p role="status" className="text-sm font-medium">{m.unsaved}</p>}
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className={primaryClass} disabled={!dirty || busy || generating} onClick={onSave}>{busy ? m.saving : m.save}</button>
        {asking ? (
          <span role="alertdialog" aria-label={m.discardAsk} className="flex flex-wrap items-center gap-2">
            <span className="text-sm font-medium">{m.discardAsk}</span>
            <button type="button" className={btnClass} onClick={() => { setAsking(false); onDiscard(); }}>{m.discardYes}</button>
            <button type="button" autoFocus className={btnClass} onClick={() => setAsking(false)}>{m.discardNo}</button>
          </span>
        ) : <button type="button" className={btnClass} disabled={!dirty || busy} onClick={() => setAsking(true)}>{m.discard}</button>}
        {why === null
          ? <a href={`/weeks/${versionId}/approve`} className="inline-flex min-h-11 min-w-11 items-center rounded border-2 border-gray-900 px-4 py-2 font-medium focus-visible:outline-2 focus-visible:outline-offset-2">{m.approve}</a>
          : <button type="button" aria-disabled="true" aria-describedby="approve-why" className="min-h-11 min-w-11 rounded border border-gray-400 px-4 py-2 text-gray-600 focus-visible:outline-2 focus-visible:outline-offset-2">{m.approve}</button>}
      </div>
      {why !== null && <p id="approve-why" className="text-sm">{why}</p>}
    </div>
  );
}
