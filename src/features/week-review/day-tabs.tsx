'use client';
import { useRef, type KeyboardEvent } from 'react';
import { messages } from '@/lib/messages.pt-BR';
import { RowsPerPage } from './rows-per-page';
import type { RowsPerDay } from './types';

const m = messages.weekReview;
export const tabId = (n: number) => `week-tab-${n}`;
export const panelId = (n: number) => `week-panel-${n}`;

/** Abas de dia no padrão acessível: setas, Home e End trocam de aba; só a aba ativa entra na ordem do Tab. */
export function DayTabs({ days, rows, active, onSelect }: { days: number[]; rows: RowsPerDay[]; active: number; onSelect: (dayIndex: number) => void }) {
  const refs = useRef(new Map<number, HTMLButtonElement>());
  const go = (i: number) => {
    const n = days[(i + days.length) % days.length]!;
    onSelect(n);
    refs.current.get(n)?.focus();
  };
  const onKey = (e: KeyboardEvent, i: number) => {
    const next = e.key === 'ArrowRight' ? i + 1 : e.key === 'ArrowLeft' ? i - 1 : e.key === 'Home' ? 0 : e.key === 'End' ? days.length - 1 : null;
    if (next === null) return;
    e.preventDefault();
    go(next);
  };
  return (
    <div role="tablist" aria-label={m.daysLabel} className="flex flex-wrap gap-2">
      {days.map((n, i) => {
        const parts = rows.filter((r) => r.dayIndex === n);
        const selected = n === active;
        return (
          <button key={n} id={tabId(n)} ref={(el) => { if (el) refs.current.set(n, el); else refs.current.delete(n); }} type="button" role="tab" aria-selected={selected} aria-controls={panelId(n)}
            tabIndex={selected ? 0 : -1} onClick={() => onSelect(n)} onKeyDown={(e) => onKey(e, i)}
            className="flex min-h-11 min-w-11 flex-col items-start rounded border border-gray-500 px-3 py-1 text-left aria-selected:border-2 aria-selected:border-gray-900 aria-selected:bg-gray-100 focus-visible:outline-2 focus-visible:outline-offset-2">
            <span className="font-medium">{m.dayTab(n)}</span>
            {parts.map((r) => <RowsPerPage key={r.part} rows={r.rows} max={r.max} part={parts.length > 1 ? r.part : undefined} compact={parts.length === 1} />)}
          </button>
        );
      })}
    </div>
  );
}
