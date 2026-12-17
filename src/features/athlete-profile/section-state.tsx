'use client';
import type { ReactNode } from 'react';
import { StateEmpty, StateError, StateLoading, StateOffline } from '@/components/states';
import { SessionRevoked } from '@/features/auth';
import { btnClass } from '@/features/shared';
import { messages } from '@/lib/messages.pt-BR';

const m = messages.profile;

export type SectionFailure = 'error' | 'offline' | 'forbidden' | 'notFound' | 'revoked' | 'consent' | 'loading';

export function NoPermission() {
  return (
    <div role="status" className="rounded border border-gray-300 p-4 text-center">
      <p className="font-semibold">{m.noPermission}</p>
      <p className="mt-1 text-sm">{m.noPermissionHelp}</p>
    </div>
  );
}

/** "Autorização recusada ou revogada": não diz se existe lesão. O treinador não decide pelo aluno, então não há botão de ativar. */
export function ConsentMissing({ onRecheck }: { onRecheck?: () => void }) {
  return (
    <div role="alert" className="rounded border border-gray-300 p-4 text-center">
      <p className="font-semibold">{m.consentTitle}</p>
      <p className="mt-1 text-sm">{m.consentHelp}</p>
      {onRecheck && <button type="button" onClick={onRecheck} className={`${btnClass} mt-3`}>{m.consentRecheck}</button>}
    </div>
  );
}

/** Estados de uma seção que não é "pronto". */
export function SectionState({ status, slow, onRetry }: { status: SectionFailure; slow?: boolean; onRetry: () => void }): ReactNode {
  switch (status) {
    case 'loading': return <StateLoading slow={slow} onRetry={onRetry} />;
    case 'offline': return <StateOffline />;
    case 'forbidden': return <NoPermission />;
    case 'revoked': return <SessionRevoked />;
    case 'consent': return <ConsentMissing onRecheck={onRetry} />;
    case 'notFound': return <StateEmpty title={messages.athletes.notFound} />;
    default: return <StateError onRetry={onRetry} />;
  }
}
