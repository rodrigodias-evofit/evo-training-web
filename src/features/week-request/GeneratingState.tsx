'use client';
import { useEffect, useRef } from 'react';
import { useSlowLoading } from '@/components/states/use-slow-loading';
import { btnClass, primaryClass } from '@/features/shared';
import { messages } from '@/lib/messages.pt-BR';
import type { WeekVersion } from './api';
import { useManualInstead } from './hooks';
import { createWeekErrorText } from './week-errors';

const m = messages.weekRequest.generating;

/** Espera da IA: explica o prazo e, se demorar, oferece "Montar à mão" (apaga este rascunho e cria um vazio, depois de confirmar). */
export function GeneratingState({ version, canAct }: { version: WeekVersion; canAct: boolean }) {
  const slow = useSlowLoading(true);
  const manual = useManualInstead(version);
  const keepWaiting = useRef<HTMLButtonElement>(null);
  const asking = manual.phase !== 'idle';
  useEffect(() => { if (manual.phase === 'asking') keepWaiting.current?.focus(); }, [manual.phase]);
  return (
    <div className="space-y-4">
      <div role="status" aria-live="polite" className="space-y-2 rounded border border-gray-300 p-4">
        <p className="font-medium">{m.working}</p>
        {slow && <p>{m.slow}</p>}
      </div>
      {slow && canAct && !asking && (
        <button type="button" onClick={() => manual.setPhase('asking')} className={btnClass}>{m.manual}</button>
      )}
      {asking && (
        <div role="group" aria-labelledby="manual-title" className="space-y-3 rounded border-2 border-gray-500 p-4">
          <h2 id="manual-title" className="font-semibold">{m.manualTitle}</h2>
          <p>{m.manualAsk}</p>
          {manual.error && <p role="alert" className="font-medium text-red-800">{manual.error}</p>}
          <div className="flex flex-wrap gap-3">
            <button type="button" disabled={manual.phase === 'working'}
              onClick={() => { void manual.run({ half: m.manualHalf, gone: m.manualGone, fail: createWeekErrorText }); }} className={primaryClass}>
              {manual.phase === 'working' ? m.manualWorking : m.manualYes}
            </button>
            <button type="button" ref={keepWaiting} disabled={manual.phase === 'working'} onClick={() => manual.setPhase('idle')} className={btnClass}>{m.manualNo}</button>
          </div>
        </div>
      )}
    </div>
  );
}

/** Resultado da IA que não deu certo: o motivo e o aviso de que a semana começou vazia. */
export function GenerationFailed({ code }: { code: string | null }) {
  return (
    <div className="space-y-1 rounded border border-gray-500 p-4">
      <h2 className="font-semibold">{m.failedTitle}</h2>
      <p>{(code && m.failure[code]) || m.failureGeneric}</p>
      <p>{m.failedEmpty}</p>
    </div>
  );
}
