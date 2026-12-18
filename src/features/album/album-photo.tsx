'use client';
import { useEffect, useRef, useState } from 'react';
import { btnClass, errorClass } from '@/features/shared';
import { messages } from '@/lib/messages.pt-BR';
import { COACH_KINDS, bffPhotoPath, fetchPhotoBlob, fetchPhotoLink, type AlbumFailure } from './api';

const m = messages.album;

type View =
  | { s: 'idle' } | { s: 'loading' } | { s: 'shown'; url: string }
  | { s: 'consent'; kinds: string[] } | { s: 'gone' } | { s: 'offline' } | { s: 'error' };

/** Nomes das autorizações, na língua da tela ("Álbum de evolução e Álbum para o treinador"). */
export const kindNames = (kinds: string[]) => kinds.map((k) => messages.consents.kind[k] ?? k).join(m.and);

function failure(f: AlbumFailure): View {
  if (f.status === 403 && f.code === 'CONSENT_REQUIRED') return { s: 'consent', kinds: f.kinds.length ? f.kinds : COACH_KINDS };
  if (f.status === 404) return { s: 'gone' };
  if (f.offline) return { s: 'offline' };
  return { s: 'error' };
}

/**
 * Uma foto do álbum. Nada carrega antes do clique em "Abrir foto": cada abertura entra no histórico de acesso do aluno.
 * Pede o link de 300 s (rota 89) e busca os bytes pelo /bff (rota 90, sem token e sem cache); link vencido no caminho é
 * pedido de novo uma vez. A imagem fica num endereço `blob:` da página, liberado ao fechar a foto ou ao sair da tela.
 * `what` descreve a foto sem o nome do aluno ("de frente de 10/01/2027").
 */
export function AlbumPhotoPanel({ photoId, what }: { photoId: string; what: string }) {
  const [view, setView] = useState<View>({ s: 'idle' });
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  const shownUrl = view.s === 'shown' ? view.url : null;
  useEffect(() => () => { if (shownUrl) URL.revokeObjectURL(shownUrl); }, [shownUrl]);

  async function open() {
    setView({ s: 'loading' });
    for (let round = 0; round < 2; round += 1) {
      const link = await fetchPhotoLink(photoId);
      if (!alive.current) return;
      if (!link.ok) return setView(failure(link));
      const path = bffPhotoPath(link.data.url);
      if (path === null) return setView({ s: 'error' });
      const img = await fetchPhotoBlob(path);
      if (!alive.current) return;
      if (img.ok) return setView({ s: 'shown', url: URL.createObjectURL(img.data) });
      if (img.status === 410 && round === 0) continue; // o link venceu entre o pedido e a busca
      return setView(failure(img));
    }
  }

  if (view.s === 'shown') {
    return (
      <figure role="group" aria-label={m.photo.panel} className="space-y-2 rounded border border-gray-500 p-2">
        {/* eslint-disable-next-line @next/next/no-img-element -- endereço blob: local; next/image não serve aqui */}
        <img src={view.url} alt={m.photo.alt(what)} className="block h-auto max-h-[70vh] w-auto max-w-full rounded" />
        <button type="button" className={btnClass} onClick={() => setView({ s: 'idle' })}>{m.photo.close}</button>
      </figure>
    );
  }
  const notice = view.s === 'consent' ? m.photo.consent(kindNames(view.kinds)) : view.s === 'gone' ? m.photo.gone
    : view.s === 'offline' ? m.photo.offline : view.s === 'error' ? m.photo.error : null;
  return (
    <div className="space-y-1">
      {view.s === 'loading' ? <p role="status" className="text-sm">{m.photo.loading}</p> : view.s === 'gone' ? null : (
        <button type="button" className={btnClass} aria-label={m.photo.openLabel(what)} onClick={() => { void open(); }}>
          {view.s === 'idle' ? m.photo.open : m.photo.retry}
        </button>
      )}
      {notice && <p role="alert" className={errorClass}>{notice}</p>}
    </div>
  );
}
