'use client';
import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { btnClass, primaryClass } from '@/features/shared';
import { messages } from '@/lib/messages.pt-BR';
import { sessionFlag } from './session-flag';

const m = messages.weekReview;
const FOCUSABLE = 'button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [href], [tabindex]:not([tabindex="-1"])';

/**
 * Tela cheia de um editor (item ou bloco). Enquanto está aberta, não dá para salvar a semana nem trocar de dia,
 * então o texto digitado não se perde. Esc e "Cancelar" pedem confirmação quando há texto mudado.
 */
export function EditorDialog({ title, changed, applyLabel, closeLabel = m.cancel, cancelAsk = m.cancelAsk, focusId, onApply, onApplyAnother, onClose, children }: {
  title: string; changed: boolean; applyLabel: string | null; closeLabel?: string; cancelAsk?: string; focusId?: string; onApply: () => void; onApplyAnother?: () => void; onClose: () => void; children: ReactNode;
}) {
  const [asking, setAsking] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const opener = document.activeElement;
    const target = focusId ? document.getElementById(focusId) : null;
    (target ?? root.current?.querySelector<HTMLElement>(FOCUSABLE))?.focus();
    return () => { if (opener instanceof HTMLElement && opener.isConnected) opener.focus(); };
  }, [focusId]);
  useEffect(() => { // fechar ou recarregar a página com texto mudado: o navegador pergunta
    if (!changed) return;
    const before = (e: BeforeUnloadEvent) => { if (!sessionFlag.ending) e.preventDefault(); };
    window.addEventListener('beforeunload', before);
    return () => window.removeEventListener('beforeunload', before);
  }, [changed]);

  const cancel = () => (changed ? setAsking(true) : onClose());
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape') { e.stopPropagation(); cancel(); return; }
    if (e.key !== 'Tab' || !root.current) return;
    const els = [...root.current.querySelectorAll<HTMLElement>(FOCUSABLE)];
    if (els.length === 0) return;
    const first = els[0]!; const last = els[els.length - 1]!;
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  };
  return (
    <div ref={root} role="dialog" aria-modal="true" aria-label={title} onKeyDown={onKey} className="fixed inset-0 z-50 overflow-y-auto gg-dialog p-4">
      <div className="mx-auto max-w-2xl space-y-4 pb-8">
        <h2>{title}</h2>
        {children}
        {asking ? (
          <div role="alertdialog" aria-label={cancelAsk} className="gg-sticky space-y-2 gg-card p-4">
            <p className="font-medium">{cancelAsk}</p>
            <div className="flex flex-wrap gap-2">
              <button type="button" className={btnClass} onClick={onClose}>{m.cancelYes}</button>
              <button type="button" autoFocus className={primaryClass} onClick={() => setAsking(false)}>{m.cancelNo}</button>
            </div>
          </div>
        ) : (
          <div className={`gg-sticky flex flex-wrap gap-2 py-3${applyLabel ? '' : ' sticky bottom-0'}`}>
            {applyLabel && <button type="button" className={primaryClass} onClick={onApply}>{applyLabel}</button>}
            {onApplyAnother && <button type="button" className={btnClass} onClick={onApplyAnother}>{m.applyAnother}</button>}
            <button type="button" className={applyLabel ? btnClass : primaryClass} onClick={cancel}>{closeLabel}</button>
          </div>
        )}
      </div>
    </div>
  );
}
