'use client';
import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import { StateEmpty, StateError, StateForbidden, StateLoading, StateOffline } from '@/components/states';
import { useSlowLoading } from '@/components/states/use-slow-loading';
import { SessionRevoked } from '@/features/auth';
import { btnClass, errorClass } from '@/features/shared';
import { messages } from '@/lib/messages.pt-BR';
import { COACH_KINDS, fetchAlbum, type AlbumFailure, type AlbumPhoto } from './api';
import { AlbumPhotoPanel, kindNames } from './album-photo';

const m = messages.album;
const dayText = (day: string) => day.split('-').reverse().join('/');

type ListState = { s: 'loading' } | { s: 'ready'; items: AlbumPhoto[]; next: string | null } | ({ s: 'failed' } & AlbumFailure);
type MoreState = 'idle' | 'loading' | 'failed';

/** Junta as fotos por dia, na ordem em que a rota 93 as entrega (dia mais novo primeiro). */
export function groupByDay(items: AlbumPhoto[]): Array<{ day: string; photos: AlbumPhoto[] }> {
  const out: Array<{ day: string; photos: AlbumPhoto[] }> = [];
  for (const p of items) {
    const last = out.at(-1);
    if (last && last.day === p.takenOn) last.photos.push(p);
    else out.push({ day: p.takenOn, photos: [p] });
  }
  return out;
}

/**
 * Lê o álbum pela rota 93. A primeira página decide o estado da tela; "Carregar mais" acrescenta páginas sem repetir foto.
 * Uma resposta antiga nunca troca a mais nova (nova tentativa ou rede de volta).
 */
function useAlbum(athleteId: string) {
  const [state, setState] = useState<ListState>({ s: 'loading' });
  const [more, setMore] = useState<MoreState>('idle');
  const seq = useRef(0);
  const first = useCallback(async () => {
    const mine = ++seq.current;
    const r = await fetchAlbum(athleteId);
    if (mine !== seq.current) return;
    setMore('idle');
    setState(r.ok ? { s: 'ready', items: r.data.items, next: r.data.nextCursor } : { s: 'failed', ...r });
  }, [athleteId]);
  useEffect(() => { void first(); }, [first]);
  const reload = useCallback(async () => { setState({ s: 'loading' }); await first(); }, [first]);
  useEffect(() => {
    const on = () => { void reload(); };
    window.addEventListener('online', on);
    return () => window.removeEventListener('online', on);
  }, [reload]);
  async function loadMore() {
    if (state.s !== 'ready' || state.next === null || more === 'loading') return;
    const mine = seq.current;
    setMore('loading');
    const r = await fetchAlbum(athleteId, state.next);
    if (mine !== seq.current) return;
    if (!r.ok) { setMore('failed'); return; }
    setMore('idle');
    setState((cur) => {
      if (cur.s !== 'ready') return cur;
      const seen = new Set(cur.items.map((p) => p.photoId));
      return { s: 'ready', items: [...cur.items, ...r.data.items.filter((p) => !seen.has(p.photoId))], next: r.data.nextCursor };
    });
  }
  const slow = useSlowLoading(state.s === 'loading');
  return { state, more, slow, reload, loadMore };
}

function ConsentMissing({ kinds, athleteId }: { kinds: string[]; athleteId: string }) {
  return (
    <div role="alert" className="mx-auto max-w-md space-y-2 p-6 text-center">
      <h2 className="text-lg font-semibold">{m.consentTitle(kindNames(kinds))}</h2>
      <p className="text-sm">{m.consentHelp}</p>
      <p><Link href={`/athletes/${athleteId}`} className="inline-flex min-h-11 items-center underline focus-visible:outline-2 focus-visible:outline-offset-2">{m.consentLink}</Link></p>
    </div>
  );
}

function PhotoItem({ photo }: { photo: AlbumPhoto }) {
  const what = m.photo.what(m.angleOf[photo.angle] ?? photo.angle, dayText(photo.takenOn));
  return (
    <li className="space-y-2 rounded border border-gray-500 p-3">
      <p className="font-semibold">{m.angle[photo.angle] ?? photo.angle}</p>
      <AlbumPhotoPanel photoId={photo.photoId} what={what} />
    </li>
  );
}

/**
 * Álbum de evolução do aluno visto pelo treinador: só os dados de cada foto (dia e ângulo) e, por foto, "Abrir foto".
 * Estados: carregando, vazio, erro, sem internet, sem permissão e autorização do aluno que falta.
 */
export function AlbumView({ athleteId }: { athleteId: string }) {
  const { state, more, slow, reload, loadMore } = useAlbum(athleteId);
  const retry = () => { void reload(); };

  if (state.s === 'failed') {
    if (state.status === 401) return <SessionRevoked />;
    if (state.status === 403 && state.code === 'CONSENT_REQUIRED') return <ConsentMissing kinds={state.kinds.length ? state.kinds : COACH_KINDS} athleteId={athleteId} />;
    if (state.status === 403) return <StateForbidden />;
    if (state.status === 404) return <StateEmpty title={m.notFound} />;
  }
  return (
    <div className="space-y-4">
      <p className="text-sm">{m.intro}</p>
      <p className="text-sm">{m.accessNote}</p>
      {state.s === 'loading' && <StateLoading slow={slow} onRetry={retry} />}
      {state.s === 'failed' && (state.offline ? <StateOffline /> : <StateError onRetry={retry} />)}
      {state.s === 'ready' && (state.items.length === 0 ? <StateEmpty title={m.empty} /> : (
        <>
          {state.next === null && <p className="text-sm font-medium">{m.count(state.items.length)}</p>}
          <div aria-label={m.list} role="region" className="space-y-4">
            {groupByDay(state.items).map((g) => (
              <section key={g.day} className="space-y-2">
                <h2 className="text-lg font-semibold">{dayText(g.day)}</h2>
                <ul aria-label={m.dayList(dayText(g.day))} className="space-y-3">
                  {g.photos.map((p) => <PhotoItem key={p.photoId} photo={p} />)}
                </ul>
              </section>
            ))}
          </div>
          {state.next !== null && (
            <div className="space-y-1">
              <button type="button" className={btnClass} disabled={more === 'loading'} onClick={() => { void loadMore(); }}>
                {more === 'loading' ? m.loadingMore : m.loadMore}
              </button>
              {more === 'failed' && <p role="alert" className={errorClass}>{m.loadMoreError}</p>}
            </div>
          )}
        </>
      ))}
    </div>
  );
}
