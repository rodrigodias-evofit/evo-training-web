'use client';
import { useEffect, useRef, useState } from 'react';
import { nav } from '@/features/auth';
import { btnClass, primaryClass } from '@/features/shared';
import { messages } from '@/lib/messages.pt-BR';
import { sessionFlag } from './session-flag';

const m = messages.weekReview;

/**
 * Com alterações não salvas, avisa antes de sair: o navegador pergunta ao fechar ou recarregar,
 * e um clique em link para outra página ou em "Sair" abre a pergunta da tela. Devolve o destino que espera resposta.
 */
export function useLeaveGuard(active: boolean) {
  const [target, setTarget] = useState<string | HTMLFormElement | null>(null);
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
      setTarget(url.pathname + url.search + url.hash);
    };
    const submit = (e: SubmitEvent) => {
      const form = e.target as HTMLFormElement;
      if (leaving.current || !form.dataset.leaves) return;
      e.preventDefault();
      e.stopPropagation();
      setTarget(form);
    };
    window.addEventListener('beforeunload', before);
    document.addEventListener('click', click, true);
    window.addEventListener('submit', submit, true);
    return () => { window.removeEventListener('beforeunload', before); document.removeEventListener('click', click, true); window.removeEventListener('submit', submit, true); };
  }, [active]);
  const leave = () => {
    if (target === null) return;
    leaving.current = true;
    if (typeof target === 'string') nav.goTo(target); else target.requestSubmit();
  };
  /** A própria tela vai sair depois de gravar (por exemplo, abrir o WOD recém-criado): a trava não pergunta mais. */
  const release = () => { leaving.current = true; };
  return { asking: target !== null, logout: target !== null && typeof target !== 'string', stay: () => setTarget(null), leave, release };
}

/** Pergunta "Sair sem salvar?". */
export function LeavePrompt({ logout, onStay, onLeave }: { logout: boolean; onStay: () => void; onLeave: () => void }) {
  return (
    <div role="alertdialog" aria-labelledby="leave-title" className="space-y-2 rounded border-2 border-amber-800 bg-white p-3">
      <h2 id="leave-title" className="font-semibold">{m.leaveTitle}</h2>
      <p className="text-sm">{logout ? m.leaveLogoutHelp : m.leaveHelp}</p>
      <div className="flex flex-wrap gap-2">
        <button type="button" className={btnClass} onClick={onLeave}>{m.leaveYes}</button>
        <button type="button" autoFocus className={primaryClass} onClick={onStay}>{m.leaveNo}</button>
      </div>
    </div>
  );
}
