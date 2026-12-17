'use client';
import { memo, type Dispatch } from 'react';
import { messages } from '@/lib/messages.pt-BR';
import { btnClass } from '@/features/shared';
import { CategoryBadge, changeValue, fmtNumber, loadText } from './category';
import type { Action } from './draft';
import { DecisionButtons } from './pending-changes';
import type { Category, Decision, DraftItem } from './types';

const m = messages.weekReview;
const small = 'min-h-11 min-w-11 rounded border border-gray-500 px-3 focus-visible:outline-2 focus-visible:outline-offset-2 disabled:opacity-50';

interface Props {
  item: DraftItem; category: Category | null; first: boolean; last: boolean;
  readOnly: boolean; canDecide: boolean; onEdit: (itemKey: string) => void; onDecide: (d: Decision[]) => void; dispatch: Dispatch<Action>;
}

/** Uma linha do dia. Só é redesenhada quando o seu item, o selo ou o bloqueio mudam; digitar no editor não passa por aqui. */
export const ItemRow = memo(function ItemRow({ item, category, first, last, readOnly, canDecide, onEdit, onDecide, dispatch }: Props) {
  const extra = [
    item.durationSec !== null ? m.seconds(item.durationSec) : '', item.distanceM !== null ? m.meters(item.distanceM) : '', item.calories !== null ? m.calories(item.calories) : '',
    item.rpe !== null ? m.rpeTarget(fmtNumber(item.rpe)) : '',
  ].filter(Boolean);
  const change = item.change;
  return (
    <li id={`item-${item.key}`} tabIndex={-1} className="space-y-2 rounded border border-gray-400 p-3 focus-visible:outline-2 focus-visible:outline-offset-2">
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-medium">{item.exerciseName}</span>
        {category && <CategoryBadge category={category} />}
        {item.retestRecommended && <span className="rounded border border-amber-800 px-2 py-0.5 text-sm text-amber-900"><span aria-hidden="true">↻ </span>{m.retest}</span>}
        {item.exerciseArchived && <span className="rounded border border-red-800 px-2 py-0.5 text-sm text-red-900"><span aria-hidden="true">✖ </span>{m.archivedExercise}</span>}
        {item.id === null && <span className="rounded border border-gray-600 px-2 py-0.5 text-sm">{m.newItem}</span>}
      </div>
      <p className="text-sm">
        {m.setsReps(item.sets, item.reps)}{item.perSide && <> {m.perSide}</>} · {loadText(item.loadKind, item.loadValue)}
        {extra.length > 0 && <> · {extra.join(' · ')}</>}
      </p>
      {item.note && <p className="text-sm">{m.noteLine(item.note)}</p>}
      {change?.state === 'pending' && (
        <div className="space-y-2 rounded border border-blue-800 p-2">
          <p className="text-sm font-medium"><span aria-hidden="true">⇄ </span>{m.changeLine(changeValue(change.field, change.from), changeValue(change.field, change.to))}</p>
          {!readOnly && item.id && <DecisionButtons name={item.exerciseName} itemId={item.id} disabled={!canDecide} onDecide={onDecide} />}
        </div>
      )}
      {change && change.state !== 'pending' && <p className="text-sm">{m.changeState[change.state]}</p>}
      {!readOnly && (
        <div className="flex flex-wrap gap-2">
          <button type="button" id={`item-${item.key}-edit`} className={btnClass} aria-label={m.edit(item.exerciseName)} onClick={() => onEdit(item.key)}>{messages.catalog.edit}</button>
          <button type="button" className={small} aria-label={m.up(item.exerciseName)} disabled={first} onClick={() => dispatch({ type: 'moveItem', itemKey: item.key, dir: -1 })}>{m.upShort}</button>
          <button type="button" className={small} aria-label={m.down(item.exerciseName)} disabled={last} onClick={() => dispatch({ type: 'moveItem', itemKey: item.key, dir: 1 })}>{m.downShort}</button>
          <button type="button" className={small} aria-label={m.remove(item.exerciseName)} onClick={() => dispatch({ type: 'removeItem', itemKey: item.key })}>{m.removeShort}</button>
        </div>
      )}
    </li>
  );
});
