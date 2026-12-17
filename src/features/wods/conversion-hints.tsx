'use client';
import { btnClass } from '@/features/shared';
import { messages } from '@/lib/messages.pt-BR';
import type { Conversion } from './api';

const m = messages.wods.conversion;

/**
 * Aviso de escalada abaixo do movimento: diz quantos alunos não têm o equipamento (só o número, nunca nomes) e, quando a tabela do método
 * tem uma conversão, oferece "Aceitar" (preenche o texto da escalada) e "Ignorar".
 */
export function ConversionHints({ items, equipmentName, onAccept, onIgnore }: {
  items: Conversion[]; equipmentName: (code: string) => string; onAccept: (text: string) => void; onIgnore: (c: Conversion) => void;
}) {
  if (items.length === 0) return null;
  return (
    <div className="space-y-2">
      {items.map((c) => (
        <div key={c.missingEquipment} role="group" aria-label={`${m.title}: ${equipmentName(c.missingEquipment)}`} className="space-y-2 rounded border border-gray-500 p-3 text-sm">
          <p className="font-medium">{m.line(equipmentName(c.missingEquipment), c.athletesMissing)}</p>
          <p>{c.conversion ? m.suggestion(c.conversion) : m.none}</p>
          <div className="flex flex-wrap gap-3">
            {c.conversion && <button type="button" className={btnClass} onClick={() => onAccept(c.conversion!)}>{m.accept}</button>}
            <button type="button" className={btnClass} onClick={() => onIgnore(c)}>{m.ignore}</button>
          </div>
        </div>
      ))}
    </div>
  );
}
