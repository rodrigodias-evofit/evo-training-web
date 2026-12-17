'use client';
import { apiBrowser } from '@/api/browser';
import type { components } from '@/api/schema';
import { useDetail } from '@/features/shared';
import { messages } from '@/lib/messages.pt-BR';

type ConsentState = components['schemas']['ConsentState'];
export type ConsentsSectionProps = { athleteId: string; consents: ConsentState[] };
const m = messages.consents;
const ORDER = ['health', 'health_diary', 'meal_ai', 'album', 'album_coach', 'bodyfat'] as const;

/** Etiqueta do estado. O texto desatualizado só muda a etiqueta de uma autorização que estaria ativa. */
export function stateLabel(c: Pick<ConsentState, 'state' | 'stale'> | undefined): string {
  if (!c) return m.state.unknown;
  if (c.state === 'granted' && c.stale) return m.state.stale;
  return (m.state as Record<string, string>)[c.state] ?? m.state.unknown;
}

/** Sem a autorização de saúde válida o sistema desconhece lesão; a nota vale para tudo o que não é "Ativa". */
export const needsHealthNote = (c: Pick<ConsentState, 'state' | 'stale'> | undefined) => !c || c.state !== 'granted' || c.stale;

/** Seis linhas fixas, só com o estado. Nunca mostra dado de saúde nem o texto da autorização. */
export function ConsentsView({ consents, bodyfatOff = false }: { consents: ConsentState[]; bodyfatOff?: boolean }) {
  return (
    <section aria-labelledby="consents-title" className="space-y-3">
      <h2 id="consents-title" className="text-lg font-semibold">{m.title}</h2>
      <p className="text-sm">{m.intro}</p>
      <ul aria-label={m.list} className="space-y-2">
        {ORDER.map((kind) => {
          const c = consents.find((x) => x.kind === kind);
          return (
            <li key={kind} data-kind={kind} className="space-y-1 rounded border border-gray-300 p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="min-w-0 break-words font-medium">{m.kind[kind] ?? kind}</span>
                <span className="rounded border border-gray-500 px-2 py-1 text-sm">{stateLabel(c)}</span>
              </div>
              {kind === 'health' && needsHealthNote(c) && <p className="text-sm">{m.healthNote}</p>}
              {kind === 'bodyfat' && bodyfatOff && <p className="text-sm">{m.notAvailable}</p>}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** Seção da ficha do aluno. A chave geral vem da API; se a leitura falhar, a seção só não mostra o aviso da função. */
export function ConsentsSection({ consents }: ConsentsSectionProps) {
  const flags = useDetail(() => apiBrowser.GET('/v1/features'));
  const off = flags.state.status === 'ready' && flags.state.data.bodyFatEstimate === false;
  return <ConsentsView consents={consents} bodyfatOff={off} />;
}
