import { messages } from '@/lib/messages.pt-BR';
import type { PdfProblem } from './api';

const m = messages.weekPdf;

/** Lista de problemas da checagem de qualidade. Mostra a sugestão de cada um, nunca o código. */
export function QaProblems({ problems }: { problems: PdfProblem[] }) {
  if (problems.length === 0) return null;
  return (
    <section aria-label={m.problems} className="mt-3 text-left">
      <h3>{m.problems}</h3>
      <ul className="mt-2 space-y-2">
        {problems.map((p, i) => (
          <li key={`${p.code}-${p.page ?? 'doc'}-${i}`} className="gg-card p-4 text-sm">
            {p.page !== null && <p className="font-medium">{m.page(p.page)}</p>}
            <p className="break-words">{p.detail}</p>
            <p className="mt-1 break-words font-medium">{p.suggestion}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}
