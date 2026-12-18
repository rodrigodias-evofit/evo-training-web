'use client';
import { useEffect, useRef, useState } from 'react';
import { btnClass, errorClass } from '@/features/shared';
import { messages } from '@/lib/messages.pt-BR';
import { bffPhotoPath, fetchPhotoBlob, fetchPhotoLink, type MealFailure } from './api';

const m = messages.meals.photo;

type View =
  | { s: 'idle' } | { s: 'loading' } | { s: 'shown'; url: string }
  | { s: 'consent'; kinds: string[] } | { s: 'gone' } | { s: 'offline' } | { s: 'error' };

export const kindNames = (kinds: string[]) =>
  kinds.map((k) => messages.consents.kind[k] ?? k).join(messages.meals.and);

function failure(f: MealFailure): View {
  if (f.status === 403 && f.code === 'CONSENT_REQUIRED') return { s: 'consent', kinds: f.kinds.length ? f.kinds : ['health', 'health_diary'] };
  if (f.status === 404) return { s: 'gone' };
  if (f.offline) return { s: 'offline' };
  return { s: 'error' };
}

/**
 * Foto de uma refeição. Abre só quando o treinador pede (cada abertura entra no histórico de acesso do aluno).
 * Pede o link de 300 s (rota 89) e busca os bytes pelo /bff; link vencido no caminho é pedido de novo uma vez.
 * A imagem fica num endereço `blob:` da página, liberado ao esconder a foto ou ao sair da tela.
 */
export function MealPhoto({ photoId, mealLabel }: { photoId: string; mealLabel: string }) {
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
      <div className="space-y-2">
        {/* eslint-disable-next-line @next/next/no-img-element -- endereço blob: local; next/image não serve aqui */}
        <img src={view.url} alt={m.alt(mealLabel)} className="block h-auto max-h-64 w-auto max-w-full rounded" />
        <button type="button" className={btnClass} onClick={() => setView({ s: 'idle' })}>{m.hide}</button>
      </div>
    );
  }
  const notice = view.s === 'consent' ? m.consent(kindNames(view.kinds)) : view.s === 'gone' ? m.gone : view.s === 'offline' ? m.offline : view.s === 'error' ? m.error : null;
  return (
    <div className="space-y-1">
      {view.s === 'loading' ? <p role="status" className="text-sm">{m.loading}</p> : view.s === 'gone' ? null : (
        <button type="button" className={btnClass} aria-label={m.showLabel(mealLabel)} onClick={() => { void open(); }}>
          {view.s === 'idle' ? m.show : m.retry}
        </button>
      )}
      {notice && <p role="alert" className={errorClass}>{notice}</p>}
    </div>
  );
}
