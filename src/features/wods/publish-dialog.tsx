'use client';
import { useEffect, useRef } from 'react';
import { btnClass, errorClass, primaryClass, selectClass } from '@/features/shared';
import { messages } from '@/lib/messages.pt-BR';
import type { Cohort } from './api';

const m = messages.wods.publish;

/**
 * Confirmação de publicar. Publicar não tem volta, então o texto diz o efeito e pede a turma (ou "Equipe inteira").
 * O foco vai para o aviso ao abrir. Fica na página (sem janela por cima), como as outras confirmações do sistema.
 */
export function PublishDialog({ cohorts, cohortId, cohortName, onCohortChange, dirty, busy, error, onConfirm, onCancel }: {
  cohorts: Cohort[]; cohortId: string; cohortName: string; onCohortChange: (id: string, name: string) => void; dirty: boolean;
  busy: boolean; error: string | null; onConfirm: () => void; onCancel: () => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => { box.current?.focus(); }, []);
  const known = cohortId === '' || cohorts.some((c) => c.id === cohortId);
  return (
    <div ref={box} tabIndex={-1} role="alertdialog" onKeyDown={(e) => { if (e.key === 'Escape' && !busy) onCancel(); }} aria-labelledby="publish-title" aria-describedby="publish-ask" className="space-y-3 rounded border-2 border-gray-700 p-4">
      <h2 id="publish-title" className="text-lg font-semibold">{m.title}</h2>
      <p id="publish-ask">{m.ask}</p>
      <div>
        <label htmlFor="publish-cohort" className="block text-sm font-medium">{m.cohort}</label>
        <select id="publish-cohort" className={selectClass} value={cohortId} disabled={busy}
          onChange={(e) => onCohortChange(e.target.value, cohorts.find((c) => c.id === e.target.value)?.name ?? '')}>
          <option value="">{messages.wods.wholeTeam}</option>
          {!known && <option value={cohortId}>{cohortName}</option>}
          {cohorts.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
      </div>
      {dirty && <p className="text-sm">{m.dirty}</p>}
      {error && <p role="alert" className={errorClass}>{error}</p>}
      <div className="flex flex-wrap gap-3">
        <button type="button" className={primaryClass} disabled={busy} onClick={onConfirm}>{busy ? m.publishing : m.confirm}</button>
        <button type="button" className={btnClass} disabled={busy} onClick={onCancel}>{m.cancel}</button>
      </div>
    </div>
  );
}
