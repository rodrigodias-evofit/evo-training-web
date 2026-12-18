'use client';
import { useState } from 'react';
import { StateEmpty, StateError, StateForbidden, StateLoading, StateOffline } from '@/components/states';
import { apiBrowser } from '@/api/browser';
import { LoadView, nav, SessionRevoked } from '@/features/auth';
import { useDetail, type Detail } from '@/features/shared';
import { messages } from '@/lib/messages.pt-BR';
import { isUuid, paths, useWodMeta, type WodDetail, type WodMeta } from './api';
import { fromWod, newDraft, type Wod } from './wod-draft';
import { WodEditor } from './wod-editor';
import { WodPdfPanel } from './wod-pdf-panel';
import { WodView } from './wod-view';

const m = messages.wods;
const linkClass = 'inline-flex min-h-11 items-center underline focus-visible:outline-2 focus-visible:outline-offset-2';
const back = <p><a href={paths.wods} className={linkClass}>{m.back}</a></p>;

/** Novo WOD: o formulário só abre depois que os formatos chegam da API. */
export function NewWod() {
  const meta = useWodMeta();
  return (
    <div className="space-y-4">
      {back}
      <h1 className="text-2xl font-semibold">{m.newTitle}</h1>
      <LoadView state={meta.state} slow={meta.slow} reload={() => { void meta.reload(); }}>
        {(md: WodMeta) => (
          <WodEditor meta={md} initial={newDraft(md.formats)} wodId={null} conversions={[]} onCreated={(w) => nav.goTo(`/wods/${w.id}`)} onPublished={(w) => nav.goTo(`/wods/${w.id}`)} />
        )}
      </LoadView>
    </div>
  );
}

function Loaded({ id }: { id: string }) {
  const detail = useDetail(() => apiBrowser.GET('/v1/wods/{wodId}', { params: { path: { wodId: id } } }));
  const meta = useWodMeta();
  const [published, setPublished] = useState<Wod | null>(null);
  // O WOD carregado fica: recarregar ao voltar a internet não pode fechar o editor e apagar o que a pessoa digitou.
  const [kept, setKept] = useState<WodDetail | null>(null);
  if (detail.state.status === 'ready' && kept === null) setKept(detail.state.data);
  const state: Detail<WodDetail> = kept ? { status: 'ready', data: kept } : detail.state;
  switch (state.status) {
    case 'loading': return <StateLoading slow={detail.slow} onRetry={() => { void detail.reload(); }} />;
    case 'offline': return <StateOffline />;
    case 'forbidden': return <StateForbidden />;
    case 'revoked': return <SessionRevoked />;
    case 'error': return <StateError onRetry={() => { void detail.reload(); }} />;
    case 'notFound': return <div className="space-y-2"><StateEmpty title={m.notFound} /><div className="text-center">{back}</div></div>;
    default: {
      const wod = published ?? state.data.wod;
      return (
        <div className="space-y-4">
          {back}
          <h1 className="break-words text-2xl font-semibold">{wod.title}</h1>
          <LoadView state={meta.state} slow={meta.slow} reload={() => { void meta.reload(); }}>
            {(md: WodMeta) => (wod.state === 'draft'
              ? <WodEditor meta={md} initial={fromWod(wod)} wodId={wod.id} conversions={state.data.conversions} onCreated={() => {}} onPublished={setPublished} />
              : <WodView wod={wod} meta={md} note={published ? m.publish.published : null} />)}
          </LoadView>
          {wod.state === 'published' && <WodPdfPanel wodId={wod.id} />}
        </div>
      );
    }
  }
}

/** Um WOD: rascunho abre o editor; publicado ou arquivado abre só para leitura. */
export function WodScreen({ id }: { id: string }) {
  return isUuid(id) ? <Loaded id={id} /> : <StateEmpty title={m.notFound} />;
}
