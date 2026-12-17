'use client';
import { memo, useState, type Dispatch } from 'react';
import { btnClass } from '@/features/shared';
import { messages } from '@/lib/messages.pt-BR';
import { BlockEditor } from './block-editor';
import type { Action } from './draft';
import { ItemRow } from './item-row';
import type { Category, CatalogMetaFull, Decision, DraftBlock } from './types';

const m = messages.weekReview;

interface Props {
  block: DraftBlock; parts: number; meta: CatalogMetaFull | null; categories: ReadonlyMap<string, Category>; filter: ReadonlySet<Category>;
  readOnly: boolean; canDecide: boolean; onEdit: (itemKey: string) => void; onAddItem: (blockKey: string) => void; onDecide: (d: Decision[]) => void; dispatch: Dispatch<Action>;
}

/** Um bloco do dia: cabeçalho, formulário do bloco e as linhas. Não muda quando outro bloco muda. */
export const BlockCard = memo(function BlockCard({ block, parts, meta, categories, filter, readOnly, canDecide, onEdit, onAddItem, onDecide, dispatch }: Props) {
  const [editing, setEditing] = useState(false);
  const [asking, setAsking] = useState(false);
  const kind = m.blockKind[block.kind];
  const format = block.format ? meta?.formats.find((f) => f.code === block.format)?.labelPt ?? block.format : null;
  const params = Object.entries(block.formatParams).filter(([, v]) => v !== null).map(([k, v]) => `${m.paramName[k] ?? k}: ${v}`);
  const shown = block.items.filter((i) => filter.size === 0 || (i.id !== null && filter.has(categories.get(i.id) ?? 'same') && categories.has(i.id)));
  return (
    <section aria-label={`${kind}, ${m.part(block.part)}`} className="space-y-2 rounded border border-gray-500 p-3">
      <header className="space-y-1">
        <h3 className="font-semibold">{kind} · {m.part(block.part)}{block.title ? ` · ${block.title}` : ''}</h3>
        {(format || params.length > 0) && <p className="text-sm">{[format, ...params].filter(Boolean).join(' · ')}</p>}
        {block.description && <p className="text-sm">{block.description}</p>}
      </header>
      {editing && (
        <BlockEditor block={block} parts={parts} meta={meta} onCancel={() => setEditing(false)} onApply={(patch) => { dispatch({ type: 'block', blockKey: block.key, patch }); setEditing(false); }} />
      )}
      {!readOnly && (
        <div className="flex flex-wrap gap-2">
          <button type="button" className={btnClass} onClick={() => setEditing(true)}>{m.blockEdit}</button>
          <button type="button" className={btnClass} onClick={() => onAddItem(block.key)}>{m.addItem}</button>
          {asking ? (
            <span role="alertdialog" aria-label={m.blockRemoveAsk} className="flex flex-wrap items-center gap-2">
              <span className="text-sm font-medium">{m.blockRemoveAsk}</span>
              <button type="button" className={btnClass} onClick={() => dispatch({ type: 'removeBlock', blockKey: block.key })}>{m.blockRemoveYes}</button>
              <button type="button" autoFocus className={btnClass} onClick={() => setAsking(false)}>{m.blockRemoveNo}</button>
            </span>
          ) : <button type="button" className={btnClass} onClick={() => (block.items.length === 0 ? dispatch({ type: 'removeBlock', blockKey: block.key }) : setAsking(true))}>{m.blockRemove}</button>}
        </div>
      )}
      {block.items.length === 0 ? <p className="text-sm">{m.blockNoItems}</p> : (
        <ul aria-label={m.list(kind)} className="space-y-2">
          {shown.map((item) => {
            const at = block.items.indexOf(item);
            return <ItemRow key={item.key} item={item} category={item.id ? categories.get(item.id) ?? null : null} first={at === 0} last={at === block.items.length - 1}
              readOnly={readOnly} canDecide={canDecide} onEdit={onEdit} onDecide={onDecide} dispatch={dispatch} />;
          })}
        </ul>
      )}
    </section>
  );
});
