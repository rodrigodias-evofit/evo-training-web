'use client';
import { useState } from 'react';
import { nav } from '@/features/auth';
import { btnClass, errorClass } from '@/features/shared';
import { formatDate, formatTime } from '@/lib/format';
import { messages } from '@/lib/messages.pt-BR';
import { duplicateWod, wodErrorText, type WodMeta } from './api';
import type { Wod } from './wod-draft';

const m = messages.wods;
const linkBtn = `${btnClass} inline-flex items-center`;
const KEYS = ['minutes', 'rounds', 'step', 'everyMin', 'times'] as const;
type Movement = Wod['blocks'][number]['movements'][number];

const measures = (x: Movement) => ([
  x.reps === null ? null : m.view.measure.reps(x.reps), x.durationSec === null ? null : m.view.measure.durationSec(x.durationSec),
  x.distanceM === null ? null : m.view.measure.distanceM(x.distanceM), x.calories === null ? null : m.view.measure.calories(x.calories),
].filter(Boolean) as string[]).join(', ');

/** WOD publicado (ou arquivado), só para ler. Duplicar cria um rascunho novo; o original não muda. */
export function WodView({ wod, meta, note }: { wod: Wod; meta: WodMeta; note?: string | null }) {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const label = meta.formats.find((f) => f.code === wod.format)?.labelPt ?? wod.format;
  const params = KEYS.flatMap((k) => (wod.formatParams[k] === null ? [] : [`${m.paramLabel[k] ?? k}: ${wod.formatParams[k]}`]));

  async function duplicate() {
    setBusy(true); setProblem(null);
    const r = await duplicateWod(wod.id);
    if (r.ok) { nav.goTo(`/wods/${r.data.id}`); return; }
    setProblem(wodErrorText(r));
    setBusy(false);
  }

  return (
    <div className="space-y-5">
      {note && <p role="status" className="text-sm font-medium">{note}</p>}
      <p>{m.view.readOnly}</p>
      <dl className="grid gap-x-6 gap-y-2 sm:grid-cols-[max-content_1fr]">
        <dt className="font-medium">{m.cols.state}</dt><dd>{m.state[wod.state] ?? wod.state}</dd>
        <dt className="font-medium">{m.view.format}</dt><dd className="break-words">{[label, ...params].join(' · ')}</dd>
        {wod.timeCapSec !== null && <><dt className="font-medium">{m.view.timeCap}</dt><dd>{m.view.minutes(Math.ceil(wod.timeCapSec / 60))}</dd></>}
        <dt className="font-medium">{m.view.modality}</dt><dd>{m.modality[wod.modality]}</dd>
        {wod.footerSplit && <><dt className="font-medium">{m.view.split}</dt><dd>{wod.footerSplit}</dd></>}
        <dt className="font-medium">{m.view.cohort}</dt><dd className="break-words">{wod.cohortName ?? m.wholeTeam}</dd>
        {wod.publishedAt && <><dt className="font-medium">{m.view.publishedAt}</dt><dd>{formatDate(wod.publishedAt)} {formatTime(wod.publishedAt)}</dd></>}
        {wod.notes && <><dt className="font-medium">{m.view.notes}</dt><dd className="break-words">{wod.notes}</dd></>}
      </dl>
      {wod.blocks.map((b) => (
        <section key={b.id} aria-label={b.title ?? m.view.blockFallback(b.position)} className="space-y-2 rounded border border-gray-400 p-3">
          <h2 className="font-semibold">{b.title ?? m.view.blockFallback(b.position)}</h2>
          {b.description && <p className="break-words">{b.description}</p>}
          <ul className="space-y-3">
            {b.movements.map((x) => (
              <li key={x.id} className="break-words">
                <p className="font-medium">{x.exerciseName}{measures(x) && `: ${measures(x)}`}</p>
                {x.rxText && <p>{m.view.rx}: {x.rxText}</p>}
                {(x.scaledExerciseName || x.scaledText) && <p>{m.view.scaled}: {[x.scaledExerciseName, x.scaledText].filter(Boolean).join(', ')}</p>}
              </li>
            ))}
          </ul>
        </section>
      ))}
      {problem && <p role="alert" className={errorClass}>{problem}</p>}
      <div className="flex flex-wrap gap-3">
        <button type="button" className={btnClass} disabled={busy} onClick={() => { void duplicate(); }}>{busy ? m.view.duplicating : m.view.duplicate}</button>
        <a href={`/wods/${wod.id}/board`} className={linkBtn}>{m.view.board}</a>
      </div>
    </div>
  );
}
