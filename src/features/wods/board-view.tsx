'use client';
import { StateEmpty, StateError, StateForbidden, StateLoading, StateOffline } from '@/components/states';
import { apiBrowser } from '@/api/browser';
import { SessionRevoked } from '@/features/auth';
import { ResponsiveTable, useDetail, type Column } from '@/features/shared';
import { formatDecimal } from '@/lib/format';
import { messages } from '@/lib/messages.pt-BR';
import { isUuid, type WodBoard } from './api';

const m = messages.wods.board;
type Group = WodBoard['groups'][number];
type Entry = Group['entries'][number];
const linkClass = 'inline-flex min-h-11 items-center underline focus-visible:outline-2 focus-visible:outline-offset-2';

/** Tempo em minutos e segundos (com horas e fração só quando há). 90000 vira "1:30". */
export function formatTimeMs(ms: number): string {
  const total = Math.floor(ms / 1000);
  const h = Math.floor(total / 3600);
  const mm = Math.floor((total % 3600) / 60);
  const ss = String(total % 60).padStart(2, '0');
  const frac = ms % 1000 === 0 ? '' : `,${String(ms % 1000).padStart(3, '0').replace(/0+$/, '')}`;
  return h > 0 ? `${h}:${String(mm).padStart(2, '0')}:${ss}${frac}` : `${mm}:${ss}${frac}`;
}

const resultText = (g: Group, e: Entry): string => {
  if (g.resultKind === 'time') return formatTimeMs(e.timeMs ?? 0);
  if (g.resultKind === 'rounds_reps') return m.rounds(e.rounds ?? 0, e.extraReps ?? 0);
  const kg = e.loadKg ?? 0;
  return m.load(Number.isInteger(kg) ? String(kg) : formatDecimal(kg, 1));
};

const columns = (g: Group): Column<Entry & { id: string }>[] => [
  { key: 'position', label: m.cols.position, cell: (e) => e.position },
  {
    key: 'athlete', label: m.cols.athlete,
    cell: (e) => (e.isMe ? <strong>{e.athleteName ?? m.athleteFallback} ({m.me})</strong> : (e.athleteName ?? m.athleteFallback)),
  },
  { key: 'result', label: m.cols.result, cell: (e) => resultText(g, e) },
];

/**
 * Quadro de resultados. Rx e escalada ficam em seções separadas, cada uma com uma tabela por tipo de resultado, na ordem que a API devolve.
 * O nome só aparece quando a API o envia; sem nome, a linha mostra "Aluno". A linha do próprio aluno (`isMe`) vem destacada.
 */
export function BoardGroups({ board }: { board: WodBoard }) {
  if (board.groups.length === 0) return <StateEmpty title={m.empty} />;
  const scales = [...new Set(board.groups.map((g) => g.scale))];
  return (
    <div className="space-y-6">
      {scales.map((scale) => (
        <section key={scale} aria-labelledby={`board-${scale}`} className="space-y-3">
          <h2 id={`board-${scale}`} className="text-xl font-semibold">{scale === 'rx' ? m.rx : m.scaled}</h2>
          {board.groups.filter((g) => g.scale === scale).map((g) => (
            <div key={g.resultKind} className="space-y-2">
              <h3 className="font-medium">{m.kind[g.resultKind]}</h3>
              <ResponsiveTable label={m.sectionLabel(scale === 'rx' ? m.rx : m.scaled, m.kind[g.resultKind]!)} rows={g.entries.map((e) => ({ ...e, id: e.athleteId ?? `${scale}-${e.position}` }))} columns={columns(g)} />
            </div>
          ))}
        </section>
      ))}
    </div>
  );
}

/** Quadro de um WOD, com os estados de tela. */
function Loaded({ wodId }: { wodId: string }) {
  const board = useDetail(() => apiBrowser.GET('/v1/wods/{wodId}/board', { params: { path: { wodId } } }));
  const { state } = board;
  switch (state.status) {
    case 'loading': return <StateLoading slow={board.slow} onRetry={() => { void board.reload(); }} />;
    case 'offline': return <StateOffline />;
    case 'forbidden': return <StateForbidden />;
    case 'revoked': return <SessionRevoked />;
    case 'error': return <StateError onRetry={() => { void board.reload(); }} />;
    case 'notFound': return <StateEmpty title={messages.wods.notFound} />;
    default: return <BoardGroups board={state.data} />;
  }
}

export function BoardView({ wodId }: { wodId: string }) {
  return (
    <div className="space-y-4">
      <p><a href={`/wods/${wodId}`} className={linkClass}>{m.back}</a></p>
      <h1 className="text-2xl font-semibold">{m.title}</h1>
      {isUuid(wodId) ? <Loaded wodId={wodId} /> : <StateEmpty title={messages.wods.notFound} />}
    </div>
  );
}
