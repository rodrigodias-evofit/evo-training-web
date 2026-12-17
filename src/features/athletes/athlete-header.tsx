'use client';
import Link from 'next/link';
import type { ComponentType } from 'react';
import { StateEmpty, StateError, StateForbidden, StateLoading, StateOffline } from '@/components/states';
import { apiBrowser } from '@/api/browser';
import type { components } from '@/api/schema';
import { SessionRevoked } from '@/features/auth';
import { useDetail } from '@/features/shared';
import { messages } from '@/lib/messages.pt-BR';
import { CoachSelect } from './coach-select';

type Summary = components['schemas']['AthleteSummary'];
export type ConsentsSectionProps = { athleteId: string; consents: Summary['consents'] };
const m = messages.athletes;

/**
 * Cabeçalho do aluno e, para o administrador, a troca de treinador. `isAdmin` só mostra ou esconde o seletor;
 * quem recusa a troca de quem não é administrador é a API. A seção de autorizações vem da página.
 */
export function AthleteHeader({ athleteId, isAdmin, consentsSection: Consents }: { athleteId: string; isAdmin: boolean; consentsSection?: ComponentType<ConsentsSectionProps> }) {
  const detail = useDetail(() => apiBrowser.GET('/v1/athletes/{athleteId}', { params: { path: { athleteId } } }));
  const { state } = detail;
  switch (state.status) {
    case 'loading': return <StateLoading slow={detail.slow} onRetry={() => { void detail.reload(); }} />;
    case 'offline': return <StateOffline />;
    case 'forbidden': return <StateForbidden />;
    case 'revoked': return <SessionRevoked />;
    case 'error': return <StateError onRetry={() => { void detail.reload(); }} />;
    case 'notFound':
      return (
        <div className="space-y-2">
          <StateEmpty title={m.notFound} />
          <p className="text-center"><Link href="/athletes" className="inline-flex min-h-11 items-center underline focus-visible:outline-2 focus-visible:outline-offset-2">{m.back}</Link></p>
        </div>
      );
    default: {
      const a = state.data;
      return (
        <div className="space-y-6">
          <header className="space-y-1">
            <h1 className="break-words text-2xl font-semibold">{a.name}</h1>
            <p className="break-all">{a.email}</p>
            <p>{m.stateLine(m.state[a.status])}</p>
            <p>{m.coachLine(a.coach?.name ?? m.noCoach)}</p>
          </header>
          {isAdmin && <CoachSelect athleteId={athleteId} current={a.coach} onChanged={() => detail.reload(true)} />}
          {Consents && <Consents athleteId={a.id} consents={a.consents} />}
        </div>
      );
    }
  }
}
