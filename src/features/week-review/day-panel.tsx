'use client';
import { useState, type Dispatch } from 'react';
import { btnClass, primaryClass, selectClass } from '@/features/shared';
import { formatDate } from '@/lib/format';
import { messages } from '@/lib/messages.pt-BR';
import { BlockCard } from './block-card';
import { CategoryBadge } from './category';
import { newBlock, type Action } from './draft';
import { panelId, tabId } from './day-tabs';
import { BLOCK_KINDS, type BlockKind, type CatalogMetaFull, type Category, type Decision, type DiffItem, type DraftDay } from './types';

const m = messages.weekReview;

interface Props {
  day: DraftDay; meta: CatalogMetaFull | null; categories: ReadonlyMap<string, Category>; filter: ReadonlySet<Category>; removed: DiffItem[];
  readOnly: boolean; canDecide: boolean; onEdit: (itemKey: string) => void; onAddItem: (blockKey: string) => void; onDecide: (d: Decision[]) => void; dispatch: Dispatch<Action>;
}

/** O conteúdo de um dia: controles do dia, blocos e, quando há base, os itens que saíram. */
export function DayPanel({ day, meta, categories, filter, removed, readOnly, canDecide, onEdit, onAddItem, onDecide, dispatch }: Props) {
  const [kind, setKind] = useState<BlockKind>('strength');
  const [part, setPart] = useState(1);
  const [asking, setAsking] = useState(false);
  const addBlock = () => {
    const block = newBlock(kind, day.parts === 2 ? part : 1);
    dispatch({ type: 'addBlock', dayIndex: day.dayIndex, block });
    onAddItem(block.key);
  };
  const shownRemoved = filter.size === 0 || filter.has('removed') ? removed : [];
  return (
    <div role="tabpanel" id={panelId(day.dayIndex)} aria-labelledby={tabId(day.dayIndex)} className="space-y-3">
      <h2 id={`day-heading-${day.dayIndex}`} tabIndex={-1} className="focus-visible:outline-2 focus-visible:outline-offset-2">
        {m.dayHeading(day.dayIndex, day.date ? formatDate(`${day.date}T12:00:00Z`) : null)}{day.title ? ` · ${day.title}` : ''}
      </h2>
      {!readOnly && (
        <div className="flex flex-wrap items-center gap-2">
          {day.parts === 1 && <button type="button" className={btnClass} onClick={() => dispatch({ type: 'day', dayIndex: day.dayIndex, patch: { parts: 2 } })}>{m.splitDay}</button>}
          {asking ? (
            <span role="alertdialog" aria-label={m.removeDayAsk(day.dayIndex)} className="flex flex-wrap items-center gap-2">
              <span className="text-sm font-medium">{m.removeDayAsk(day.dayIndex)}</span>
              <button type="button" className={btnClass} onClick={() => dispatch({ type: 'removeDay', dayIndex: day.dayIndex })}>{m.removeDayYes}</button>
              <button type="button" autoFocus className={btnClass} onClick={() => setAsking(false)}>{m.removeDayNo}</button>
            </span>
          ) : <button type="button" className={btnClass} onClick={() => setAsking(true)}>{m.removeDay}</button>}
        </div>
      )}
      {day.blocks.length === 0 && <p className="text-sm">{readOnly ? m.dayEmpty : m.blockHint}</p>}
      {day.blocks.map((b) => (
        <BlockCard key={b.key} block={b} parts={day.parts} meta={meta} categories={categories} filter={filter} readOnly={readOnly} canDecide={canDecide}
          onEdit={onEdit} onAddItem={onAddItem} onDecide={onDecide} dispatch={dispatch} />
      ))}
      {shownRemoved.length > 0 && (
        <section aria-label={m.removedTitle} className="space-y-1 gg-danger p-3">
          <h3>{m.removedTitle}</h3>
          <ul className="space-y-1">
            {shownRemoved.map((r, i) => <li key={`${r.exerciseName}-${i}`} className="flex flex-wrap items-center gap-2 text-sm"><CategoryBadge category="removed" /><span>{m.removedLine(r.exerciseName)}</span></li>)}
          </ul>
        </section>
      )}
      {!readOnly && (
        <div className="flex flex-wrap items-end gap-2 border-t border-gg-line pt-3">
          <div>
            <label htmlFor={`nk-${day.dayIndex}`} className="block">{m.blockKindField}</label>
            <select id={`nk-${day.dayIndex}`} className={selectClass} value={kind} onChange={(e) => setKind(e.target.value as BlockKind)}>
              {BLOCK_KINDS.map((k) => <option key={k} value={k}>{m.blockKind[k]}</option>)}
            </select>
          </div>
          {day.parts === 2 && (
            <div>
              <label htmlFor={`np-${day.dayIndex}`} className="block">{m.blockPart}</label>
              <select id={`np-${day.dayIndex}`} className={selectClass} value={part} onChange={(e) => setPart(Number(e.target.value))}>
                <option value={1}>{m.part(1)}</option><option value={2}>{m.part(2)}</option>
              </select>
            </div>
          )}
          <button type="button" className={primaryClass} onClick={addBlock}>{m.blockAdd}</button>
        </div>
      )}
    </div>
  );
}
