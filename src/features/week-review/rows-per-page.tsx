import { messages } from '@/lib/messages.pt-BR';

const m = messages.weekReview;
/** "11 de 13 linhas". Acima de 12 é aviso e acima de 13 é erro, e a tela diz isso por texto, não só por cor. O limite vem da API. */
export function RowsPerPage({ rows, max, part, compact }: { rows: number; max: number; part?: number; compact?: boolean }) {
  const level = rows > max ? 'over' : rows >= max ? 'full' : 'ok';
  const tone = level === 'over' ? 'text-red-900 font-semibold' : level === 'full' ? 'text-amber-900 font-semibold' : '';
  const text = part !== undefined && !compact ? m.rowsLabel(part, rows, max) : m.rows(rows, max);
  return (
    <span className={`text-sm ${tone}`}>
      {text}
      {level === 'full' && <> <span aria-hidden="true">●</span> {m.rowsFull}</>}
      {level === 'over' && <> <span aria-hidden="true">✖</span> {m.rowsOver}</>}
    </span>
  );
}
