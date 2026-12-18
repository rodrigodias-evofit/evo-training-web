'use client';
import { useId, useState, type KeyboardEvent } from 'react';
import { Field, btnClass } from '@/features/shared';
import { messages } from '@/lib/messages.pt-BR';
import type { Conversion } from './api';
import { ConversionHints } from './conversion-hints';
import { ExercisePicker } from './exercise-picker';
import type { MovementDraft } from './wod-draft';

const m = messages.wods.editor;
type Tab = 'rx' | 'scaled';
const TABS: Tab[] = ['rx', 'scaled'];
const tabClass = 'min-h-11 min-w-11 flex-1 border-b-2 px-4 py-2 font-medium focus-visible:outline-2 focus-visible:outline-offset-2 aria-selected:border-current border-transparent';
/** Campos de cada aba. `''` é o erro do movimento inteiro (sem medida), que se corrige na aba Rx. */
const RX_FIELDS = ['', 'exerciseId', 'reps', 'durationSec', 'distanceM', 'calories', 'rxText'];
const SCALED_FIELDS = ['scaledExerciseId', 'scaledText'];
/** Botão de subir ou descer: no topo ou no fim fica `aria-disabled` (não `disabled`), para o foco não sair dele depois de mover. */
export function MoveButton({ id, label, short, can, onMove }: { id: string; label: string; short: string; can: boolean; onMove: () => void }) {
  return (
    <button type="button" id={id} className={`${btnClass} aria-disabled:opacity-50`} aria-label={label} aria-disabled={can ? undefined : true} onClick={() => { if (can) onMove(); }}>{short}</button>
  );
}

/**
 * Cartão de um movimento. As abas "Rx" e "Escalada" ficam no mesmo cartão. `errors` devolve a mensagem de um campo (ou do movimento, com `''`).
 * As sugestões de conversão chegam já filtradas para este movimento; aceitar uma preenche o texto da escalada e abre a aba.
 */
export function MovementRow({ blockNo, movementNo, value, onChange, onRemove, canRemove, errors, hints, equipmentName, onIgnore, move }: {
  blockNo: number; movementNo: number; value: MovementDraft; onChange: (patch: Partial<MovementDraft>) => void; onRemove: () => void; canRemove: boolean;
  errors: (field: string) => string | undefined; hints: Conversion[]; equipmentName: (code: string) => string; onIgnore: (c: Conversion) => void;
  /** Subir e descer no bloco. `idOf` dá o id de cada botão, para o editor devolver o foco depois de mover. */
  move: { canUp: boolean; canDown: boolean; onUp: () => void; onDown: () => void; idOf: (dir: 'up' | 'down') => string };
}) {
  const id = useId();
  const [tab, setTab] = useState<Tab>('rx');
  const [accepted, setAccepted] = useState(false);
  const label = m.movementN(blockNo, movementNo);
  const what = value.exerciseName || m.movementWhat(blockNo, movementNo);
  const hasError: Record<Tab, boolean> = { rx: RX_FIELDS.some((f) => errors(f)), scaled: SCALED_FIELDS.some((f) => errors(f)) };
  const num = (k: 'reps' | 'durationSec' | 'distanceM' | 'calories', text: string) => (
    <Field label={text} type="text" inputMode="numeric" autoComplete="off" maxLength={6} value={value[k]} error={errors(k)} onChange={(e) => onChange({ [k]: e.target.value })} />
  );

  function onKey(e: KeyboardEvent<HTMLButtonElement>) {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    e.preventDefault();
    const next = TABS[(TABS.indexOf(tab) + (e.key === 'ArrowRight' ? 1 : TABS.length - 1)) % TABS.length]!;
    setTab(next);
    document.getElementById(`${id}-tab-${next}`)?.focus();
  }

  return (
    <fieldset className="min-w-0 space-y-3 rounded border border-gray-400 p-3">
      <legend className="px-1 text-sm font-semibold">{label}</legend>
      {errors('') && <p role="alert" className="text-sm font-medium text-red-800">{errors('')}</p>}
      <div role="tablist" aria-label={`${m.tabs}: ${label}`} className="flex">
        {TABS.map((t) => (
          <button key={t} type="button" role="tab" id={`${id}-tab-${t}`} aria-selected={tab === t} aria-controls={`${id}-panel-${t}`} tabIndex={tab === t ? 0 : -1}
            className={tabClass} onClick={() => setTab(t)} onKeyDown={onKey}>
            <span className={hasError[t] ? 'font-semibold text-red-800' : undefined}>{`${t === 'rx' ? m.tabRx : m.tabScaled}${hasError[t] ? ` (${m.tabHasError})` : ''}`}</span>
          </button>
        ))}
      </div>
      <div role="tabpanel" id={`${id}-panel-rx`} aria-labelledby={`${id}-tab-rx`} hidden={tab !== 'rx'} className="space-y-3">
        <ExercisePicker label={label} value={value.exerciseId ? { id: value.exerciseId, name: value.exerciseName } : null} error={errors('exerciseId')}
          onChange={(p) => onChange({ exerciseId: p?.id ?? '', exerciseName: p?.name ?? '' })} />
        <div className="grid grid-cols-2 gap-3" data-error-focus={errors('') ? true : undefined}>
          {num('reps', m.reps)}
          {num('durationSec', m.durationSec)}
          {num('distanceM', m.distanceM)}
          {num('calories', m.calories)}
        </div>
        <Field label={m.rxText} hint={m.rxHint} maxLength={60} autoComplete="off" value={value.rxText} error={errors('rxText')} onChange={(e) => onChange({ rxText: e.target.value })} />
      </div>
      <div role="tabpanel" id={`${id}-panel-scaled`} aria-labelledby={`${id}-tab-scaled`} hidden={tab !== 'scaled'} className="space-y-3">
        <ExercisePicker optional label={`${m.scaledExercise} (${label})`} value={value.scaledExerciseId ? { id: value.scaledExerciseId, name: value.scaledExerciseName } : null} error={errors('scaledExerciseId')}
          onChange={(p) => onChange({ scaledExerciseId: p?.id ?? '', scaledExerciseName: p?.name ?? '' })} />
        <Field label={m.scaledText} hint={m.scaledHint} maxLength={60} autoComplete="off" value={value.scaledText} error={errors('scaledText')}
          onChange={(e) => { setAccepted(false); onChange({ scaledText: e.target.value }); }} />
        {accepted && <p role="status" className="text-sm font-medium">{messages.wods.conversion.accepted}</p>}
      </div>
      <ConversionHints items={hints} equipmentName={equipmentName} onIgnore={onIgnore} onAccept={(text) => { onChange({ scaledText: text.slice(0, 60) }); setTab('scaled'); setAccepted(true); }} />
      <div className="flex flex-wrap gap-3">
        {(move.canUp || move.canDown) && (
          <>
            <MoveButton id={move.idOf('up')} label={m.moveUp(what)} short={m.moveUpShort} can={move.canUp} onMove={move.onUp} />
            <MoveButton id={move.idOf('down')} label={m.moveDown(what)} short={m.moveDownShort} can={move.canDown} onMove={move.onDown} />
          </>
        )}
        {canRemove && <button type="button" className={btnClass} onClick={onRemove}>{m.removeMovement(blockNo, movementNo)}</button>}
      </div>
    </fieldset>
  );
}
