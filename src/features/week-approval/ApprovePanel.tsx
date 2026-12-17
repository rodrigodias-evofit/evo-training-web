'use client';
import Link from 'next/link';
import { useMemo, useRef, useState } from 'react';
import { btnClass, primaryClass } from '@/features/shared';
import { messages } from '@/lib/messages.pt-BR';
import { approveWeek, type Approved, type ApproveBody, type Diff, type Validation, type Violation } from './api';
import { formatDay } from './dates';
import { approvalErrorText } from './errors';
import { createKeyHolder, keepsKey } from './key-holder';

const m = messages.weekApproval;
const COUNT_ORDER = ['up', 'down', 'swapped', 'added', 'removed', 'same', 'format_order'] as const;
const linkClass = 'inline-flex min-h-11 items-center underline focus-visible:outline-2 focus-visible:outline-offset-2';

function Where({ v }: { v: Violation }) {
  const parts = [v.dayIndex ? m.day(v.dayIndex) : null, v.exerciseName].filter(Boolean).join(' · ');
  return (
    <li className="space-y-0.5">
      <p className="break-words font-medium">{v.title}</p>
      {parts && <p className="break-words text-sm">{parts}</p>}
      {v.suggestion && <p className="break-words text-sm">{v.suggestion}</p>}
    </li>
  );
}

/** Resumo da diferença: contagens das 7 categorias e o texto que será gravado como resumo de mudanças. */
function Changes({ diff }: { diff: Diff }) {
  const base = diff.baseKind === 'previous_week' ? (diff.previousStartDate ? m.basePreviousWeek(formatDay(diff.previousStartDate)) : '')
    : diff.baseKind === 'previous_version' ? m.basePreviousVersion : m.baseNone;
  return (
    <section aria-labelledby="changes-title" className="space-y-2">
      <h2 id="changes-title" className="text-lg font-semibold">{m.changesTitle}</h2>
      <p className="text-sm">{base}</p>
      <dl className="grid grid-cols-2 gap-x-4 gap-y-1 sm:grid-cols-4">
        {COUNT_ORDER.map((k) => (
          <div key={k} className="flex justify-between gap-2 rounded border border-gray-300 px-2 py-1">
            <dt className="min-w-0 break-words text-sm">{m.count[k]}</dt>
            <dd className="font-semibold">{diff.counts[k]}</dd>
          </div>
        ))}
      </dl>
      <p className="whitespace-pre-line break-words">{diff.summaryText}</p>
    </section>
  );
}

/**
 * Corpo da aprovação: regras abertas, mudanças sem decisão, avisos com uma caixa cada e a caixa das restrições.
 * "Aprovar" só habilita quando nada disso falta. Quem decide de verdade é a API, que revalida tudo.
 */
export function ApprovePanel({ versionId, validation, diff, onPublished, onStale, onRefresh }: {
  versionId: string; validation: Validation; diff: Diff; onPublished: (r: Approved) => void; onStale: () => void; onRefresh: () => void;
}) {
  const [checked, setChecked] = useState<string[]>([]);
  const [restriction, setRestriction] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ text: string; violations: Violation[] } | null>(null);
  const holder = useMemo(() => createKeyHolder(), []);
  const inFlight = useRef(false);

  const hard = validation.errors.filter((e) => e.rule !== 'R12');
  const pending = Math.max(validation.pendingChangeCount, validation.errors.filter((e) => e.rule === 'R12').length);
  const groups = [...new Set(validation.warnings.map((w) => w.rule))];
  const confirmed = groups.filter((g) => checked.includes(g));
  const needsRestriction = validation.restrictionConfirmRequired;
  const reasons = ([
    hard.length > 0 ? m.why.rules : null, pending > 0 ? m.why.pending : null,
    confirmed.length < groups.length ? m.why.warnings : null, needsRestriction && !restriction ? m.why.restriction : null,
  ] as (string | null)[]).filter((x): x is string => x !== null);
  const blocked = reasons.length > 0;

  async function approve() {
    if (blocked || inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setError(null);
    const body: ApproveBody = { confirmedWarnings: confirmed as ApproveBody['confirmedWarnings'], ...(needsRestriction ? { restrictionConfirmed: true } : {}) };
    const r = await approveWeek(versionId, body, holder.keyFor({ versionId, body }));
    if (r.ok) { holder.done(); onPublished(r.data); return; }
    if (!keepsKey(r)) holder.done();
    const raw = r.details.violations;
    setError({ text: approvalErrorText(r), violations: r.code === 'WEEK_RULE_VIOLATION' && Array.isArray(raw) ? (raw as Violation[]) : [] });
    inFlight.current = false;
    setBusy(false);
    if (r.code === 'WEEK_NOT_EDITABLE') onStale(); else if (r.code && r.status < 500 && r.status !== 0) onRefresh();
  }

  return (
    <div className="space-y-6">
      <Changes diff={diff} />
      {hard.length > 0 && (
        <section aria-labelledby="rules-title" className="space-y-2 rounded border-2 border-gray-500 p-4">
          <h2 id="rules-title" className="text-lg font-semibold">{m.rulesTitle}</h2>
          <p>{m.rulesHelp}</p>
          <ul className="space-y-2">{hard.map((v, i) => <Where key={`${v.rule}-${v.itemId ?? i}`} v={v} />)}</ul>
          <Link href={`/weeks/${versionId}`} className={linkClass}>{m.rulesFix}</Link>
        </section>
      )}
      {pending > 0 && (
        <section aria-labelledby="pending-title" className="space-y-2 rounded border-2 border-gray-500 p-4">
          <h2 id="pending-title" className="text-lg font-semibold">{m.pendingTitle}</h2>
          <p>{m.pendingText(pending)}</p>
          <Link href={`/weeks/${versionId}`} className={linkClass}>{m.rulesFix}</Link>
        </section>
      )}
      {groups.length > 0 && (
        <fieldset className="space-y-3">
          <legend className="text-lg font-semibold">{m.warningsTitle}</legend>
          <p className="text-sm">{m.warningsHelp}</p>
          {groups.map((rule) => {
            const items = validation.warnings.filter((w) => w.rule === rule);
            const id = `warn-${rule}`;
            return (
              <div key={rule} className="space-y-1 rounded border border-gray-300 p-3">
                <label htmlFor={id} className="flex min-h-11 items-center gap-3">
                  <input id={id} type="checkbox" checked={checked.includes(rule)} onChange={(e) => setChecked((c) => (e.target.checked ? [...c, rule] : c.filter((x) => x !== rule)))} className="h-5 w-5 shrink-0" />
                  <span className="min-w-0 break-words">{m.warningBox(items[0]!.title)}</span>
                </label>
                <ul className="space-y-2 pl-8">{items.map((v, i) => <Where key={`${rule}-${v.itemId ?? i}`} v={v} />)}</ul>
              </div>
            );
          })}
        </fieldset>
      )}
      {needsRestriction && (
        <label className="flex min-h-11 items-center gap-3">
          <input type="checkbox" checked={restriction} onChange={(e) => setRestriction(e.target.checked)} className="h-5 w-5 shrink-0" />
          <span>{m.restrictionBox}</span>
        </label>
      )}
      <div className="space-y-3 rounded border-2 border-gray-500 p-4">
        <p id="publish-warning" className="font-semibold">{m.publishWarning}</p>
        {blocked && <ul className="list-disc pl-5 text-sm">{reasons.map((r) => <li key={r}>{r}</li>)}</ul>}
        <div role="status" aria-live="polite">{busy && m.approving}</div>
        {error && (
          <div role="alert" className="space-y-2 font-medium text-red-800">
            <p>{error.text}</p>
            {error.violations.length > 0 && <ul className="space-y-2">{error.violations.map((v, i) => <Where key={`${v.rule}-${i}`} v={v} />)}</ul>}
          </div>
        )}
        <div className="flex flex-wrap gap-3">
          <button type="button" disabled={blocked || busy} aria-describedby="publish-warning" onClick={() => { void approve(); }} className={primaryClass}>{busy ? m.approving : m.approve}</button>
          <Link href={`/weeks/${versionId}`} className={`${btnClass} inline-flex items-center`}>{m.backToWeek}</Link>
        </div>
      </div>
    </div>
  );
}
