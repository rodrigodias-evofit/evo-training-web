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
      {version.state === 'published' && <p role="status" className="gg-card p-4">{m.readOnlyPublished}</p>}
      {version.state === 'archived' && <p role="status" className="gg-card p-4">{m.readOnlyArchived}</p>}
      {generating && (
        <div role="status" className="gg-info p-3">
          <p className="font-semibold">{m.generating}</p>
          <p className="text-sm">{m.generatingHelp}</p>
        </div>
      )}
      {failed && <p role="alert" className="gg-warning p-3">{m.generationFailed}</p>}
      {restorable && (
        <div role="alert" className="space-y-2 gg-warning p-3">
          <p className="font-semibold">{m.restoreTitle}</p>
          <p className="text-sm">{m.restoreHelp}</p>
          <div className="flex flex-wrap gap-2">
            <button type="button" className={primaryClass} onClick={onRestore}>{m.restore}</button>
            <button type="button" className={btnClass} onClick={onDrop}>{m.restoreDrop}</button>
          </div>
        </div>
      )}
      {notice && <p role={notice.kind === 'error' ? 'alert' : 'status'} className={`p-3 ${notice.kind === 'error' ? 'gg-danger' : 'gg-card text-gg-green'}`}>{notice.text}</p>}
    </div>
  );
}

/** Barra de baixo: salvar, descartar e o link da aprovação, que só abre conforme a validação que a API devolveu. */
export function SaveBar({ versionId, savedMessage, validation, validationReady, dirty, busy, generating, readOnly, onSave, onDiscard }: {
  versionId: string; savedMessage?: string; validation: Validation | null; validationReady: boolean; dirty: boolean; busy: boolean; generating: boolean; readOnly: boolean;
  onSave: () => void; onDiscard: () => void;
}) {
  const [asking, setAsking] = useState(false);
  const why = dirty ? m.approveWhy.dirty : generating ? m.approveWhy.generating : !validation || !validationReady ? m.approveWhy.loading
    : validation.errors.length > 0 ? m.approveWhy.errors : validation.pendingChangeCount > 0 ? m.approveWhy.pending : null;
  const showResult = !dirty && !busy && !generating && validationReady && validation;
  if (readOnly) return null;
  return (
    <div className="gg-sticky space-y-2 py-3">
      {!dirty && savedMessage && <p role="status" className="text-sm font-semibold text-gg-green">{savedMessage}</p>}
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
          ? <a href={`/weeks/${versionId}/approve`} className="gg-secondary">{m.approve}</a>
          : <button type="button" aria-disabled="true" aria-describedby="approve-why" className="gg-secondary">{m.approve}</button>}
      </div>
      {(why !== null || (showResult && validation.warnings.length > 0)) && (
        <div className="flex flex-wrap items-center gap-x-4 text-sm">
          {why !== null && <p id="approve-why">{why}</p>}
          {showResult && validation.errors.length > 0 && (
            <a href="#violations-title" className="inline-flex min-h-11 items-center underline">{m.viewErrors(validation.errors.length)}</a>
          )}
          {showResult && validation.warnings.length > 0 && (
            <a href="#warnings-title" className="inline-flex min-h-11 items-center underline">{m.viewWarnings(validation.warnings.length)}</a>
          )}
        </div>
      )}
    </div>
  );
}
