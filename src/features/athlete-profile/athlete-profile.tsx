'use client';
import Link from 'next/link';
import { apiBrowser } from '@/api/browser';
import { useDetail } from '@/features/shared';
import { messages } from '@/lib/messages.pt-BR';
import { InjuriesSection } from './injuries-section';
import { MarksSection } from './marks-section';
import { ProfileSection } from './profile-section';

/**
 * Página da ficha do aluno. `isCoach` só decide o que a tela mostra (campos editáveis, pedidos de marca e lesão);
 * quem decide o acesso é a API. A lista de equipamentos e de padrões vem do catálogo, lida uma vez.
 */
export function AthleteProfile({ athleteId, isCoach }: { athleteId: string; isCoach: boolean }) {
  const meta = useDetail(() => apiBrowser.GET('/v1/catalog/meta'));
  return (
    <div className="space-y-8">
      <header className="space-y-1">
        <h1 className="text-2xl font-semibold">{messages.profile.title}</h1>
        <Link href={`/athletes/${athleteId}`} className="inline-flex min-h-11 items-center underline focus-visible:outline-2 focus-visible:outline-offset-2">{messages.profile.back}</Link>
      </header>
      <ProfileSection athleteId={athleteId} canEdit={isCoach} equipment={meta.state.status === 'ready' ? meta.state.data.equipment : []} equipmentFailed={meta.state.status === 'error' || meta.state.status === 'offline'} />
      <MarksSection athleteId={athleteId} allowed={isCoach} />
      <InjuriesSection athleteId={athleteId} allowed={isCoach} patterns={meta.state.status === 'ready' ? meta.state.data.patterns : []} />
    </div>
  );
}
