import type { ReactNode } from 'react';
import { cellClass } from './ui';

export interface Column<T> { key: string; label: string; cell: (row: T) => ReactNode; breakAll?: boolean }

/** Tabela acima de 640 px e cartões abaixo (cada célula mostra o rótulo antes do valor). */
export function ResponsiveTable<T extends { id: string }>({ label, rows, columns }: { label: string; rows: T[]; columns: Column<T>[] }) {
  return (
    <table role="table" aria-label={label} className="w-full text-left text-sm max-sm:block">
      <thead role="rowgroup" className="max-sm:sr-only">
        <tr role="row" className="border-b border-gray-300">
          {columns.map((c) => <th key={c.key} role="columnheader" scope="col" className="px-3 py-2 font-semibold">{c.label}</th>)}
        </tr>
      </thead>
      <tbody role="rowgroup" className="max-sm:block">
        {rows.map((r) => (
          <tr key={r.id} role="row" className="border-b border-gray-300 max-sm:mb-3 max-sm:block max-sm:space-y-2 max-sm:rounded max-sm:border max-sm:p-3">
            {columns.map((c) => (
              <td key={c.key} role="cell" data-label={c.label} className={cellClass}>
                <span className={`min-w-0 ${c.breakAll ? 'break-all' : 'break-words'}`}>{c.cell(r)}</span>
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
