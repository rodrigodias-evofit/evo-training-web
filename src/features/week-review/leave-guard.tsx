'use client';
import { useEffect, useRef, useState } from 'react';
import { nav } from '@/features/auth';
import { btnClass, primaryClass } from '@/features/shared';
import { messages } from '@/lib/messages.pt-BR';
import { sessionFlag } from './session-flag';

const m = messages.weekReview;

/**
 * Com alterações não salvas, avisa antes de sair: o navegador pergunta ao fechar ou recarregar,
 * e um clique em link para outra página abre a pergunta da tela. Devolve o destino que espera resposta.
 */
export function useLeaveGuard(active: boolean) {
  const [href, setHref] = useState<string | null>(null);
  const leaving = useRef(false);
  useEffect(() => {
    if (!active) return;
    const before = (e: BeforeUnloadEvent) => { if (!leaving.current && !sessionFlag.ending) e.preventDefault(); };
    const click = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as Element | null)?.closest?.('a[href]') as HTMLAnchorElement | null;
      if (!a || (a.target && a.target !== '_self') || a.hasAttribute('download')) return;
      const url = new URL(a.href, window.location.href);
      if (url.origin !== window.location.origin || (url.pathname === window.location.pathname && url.search === window.location.search)) return;
      e.preventDefault();
      e.stopPropagation();
      setHref(url.pathname + url.search + url.hash);
    };
    window.addEventListener('beforeunload', before);
    document.addEventListener('click', click, true);
    return () => { window.removeEventListener('beforeunload', before); document.removeEventListener('click', click, true); };
  }, [active]);
  return { href, stay: () => setHref(null), leave: () => { if (href) { leaving.current = true; nav.goTo(href); } } };
}

/** Pergunta "Sair sem salvar?". */
export function LeavePrompt({ onStay, onLeave }: { onStay: () => void; onLeave: () => void }) {
  return (
    <div role="alertdialog" aria-labelledby="leave-title" className="space-y-2 rounded border-2 border-amber-800 bg-white p-3">
      <h2 id="leave-title" className="font-semibold">{m.leaveTitle}</h2>
      <p className="text-sm">{m.leaveHelp}</p>
      <div className="flex flex-wrap gap-2">
        <button type="button" className={btnClass} onClick={onLeave}>{m.leaveYes}</button>
        <button type="button" autoFocus className={primaryClass} onClick={onStay}>{m.leaveNo}</button>
      </div>
    </div>
  );
}
