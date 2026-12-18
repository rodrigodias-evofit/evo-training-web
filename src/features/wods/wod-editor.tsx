'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Field, btnClass, errorClass, fieldClass, primaryClass, selectClass } from '@/features/shared';
import { LeavePrompt, useLeaveGuard } from '@/features/week-review';
import { messages } from '@/lib/messages.pt-BR';
import { loadDetail, publishWod, saveWod, useActiveCohorts, wodErrorText, type Conversion, type WodMeta } from './api';
import { createKeyHolder } from './idempotency';
import { clearLocalDraft, readLocalDraft, saveLocalDraft, type StoredWod } from './local-draft';
import { MoveButton, MovementRow } from './movement-row';
import { PublishDialog } from './publish-dialog';
import {
  MAX_BLOCKS, MAX_PER_BLOCK, moveBlock, movementPath, moveMovement, newBlock, newMovement, toRequest, trioFooterPreview, validateWodDraft, violationText, withFreshKeys,
  type BlockDraft, type FormatInfo, type MovementDraft, type Modality, type Violation, type Wod, type WodDraft, type WodRequest,
} from './wod-draft';

const m = messages.wods.editor;
/** Avisos que aparecem enquanto a pessoa digita: trio, limite de movimentos, número inválido e parâmetro do formato já preenchido. O resto espera o primeiro "Salvar". */
const isLive = (d: WodDraft, v: Violation) => v.rule === 'R07' || v.rule === 'R11' || v.rule === 'RANGE'
  || (v.rule === 'FORMAT' && v.path.startsWith('formatParams.') && (d.params[v.path.split('.')[1]!] ?? '').trim() !== '');

/** Compara o pedido sem a turma: publicar leva a turma no próprio pedido, então trocá-la não obriga a salvar antes. */
const comparable = (r: WodRequest) => JSON.stringify({ ...r, cohortId: null });
/** Assinatura do rascunho inteiro (com a turma), para saber se a pessoa mudou algo desde que abriu a tela. */
const signature = (d: WodDraft, formats: FormatInfo[]) => { try { return JSON.stringify(toRequest(d, formats)); } catch { return null; } };
const moveId = (key: string, dir: 'up' | 'down') => `wod-move-${key}-${dir}`;

/** Leva o foco ao primeiro campo com erro. Se o campo está na aba escondida do movimento (Rx ou Escalada), abre a aba antes. */
function focusFirstError(form: HTMLFormElement | null): (() => void) | undefined {
  const el = form?.querySelector<HTMLElement>('[aria-invalid="true"], [data-error-focus]');
  const target = el?.matches('input, select, textarea') ? el : el?.querySelector<HTMLElement>('input, select, textarea');
  if (!target) return undefined;
  const panel = target.closest<HTMLElement>('[role="tabpanel"]');
  if (!panel?.hidden) { target.focus(); return undefined; }
  document.getElementById(panel.getAttribute('aria-labelledby') ?? '')?.click();
  const t = window.setTimeout(() => target.focus(), 0); // a aba abre na próxima pintura
  return () => window.clearTimeout(t);
}

export interface EditorProps {
  meta: WodMeta; initial: WodDraft; wodId: string | null; conversions: Conversion[];
  /** Rascunho novo gravado pela primeira vez (e não publicado): a página abre o WOD. */
  onCreated: (w: Wod) => void; onPublished: (w: Wod) => void;
}

/**
 * Editor do rascunho. A validação local avisa cedo (trio, limite de movimentos, formato) e desliga "Publicar"; o servidor decide.
 * Publicar pede confirmação, salva antes se houver mudança e reenvia a mesma `Idempotency-Key` quando a rede falha.
 */
export function WodEditor({ meta, initial, wodId, conversions: first, onCreated, onPublished }: EditorProps) {
  const formats: FormatInfo[] = meta.formats;
  const [draft, setDraft] = useState<WodDraft>(initial);
  const [id, setId] = useState<string | null>(wodId);
  const [base, setBase] = useState<string | null>(() => (wodId ? comparable(toRequest(initial, formats)) : null));
  const [conversions, setConversions] = useState<Conversion[]>(first);
  const [ignored, setIgnored] = useState<Set<string>>(new Set());
  const [serverErrors, setServerErrors] = useState<{ rule: string; path: string }[]>([]);
  const [showAll, setShowAll] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [pubBusy, setPubBusy] = useState(false);
  const [pubError, setPubError] = useState<string | null>(null);
  const [holder] = useState(() => createKeyHolder());
  const [openedAs] = useState(() => signature(initial, formats));
  // Cópia guardada neste aparelho por uma sessão que acabou: a tela oferece restaurar se ela difere do WOD aberto.
  const [atOpen] = useState(() => readLocalDraft(wodId));
  const [restorable, setRestorable] = useState<StoredWod | null>(() => (atOpen && signature(atOpen.draft, formats) !== openedAs ? atOpen : null));
  const [focusTick, setFocusTick] = useState(0);
  const formRef = useRef<HTMLFormElement>(null);
  const pendingFocus = useRef<string | null>(null);
  const cohorts = useActiveCohorts();
  const cohortList = cohorts.status === 'ready' ? cohorts.cohorts : [];

  const violations = useMemo(() => validateWodDraft(draft, formats), [draft, formats]);
  const dirty = id === null || comparable(toRequest(draft, formats)) !== base;
  /** Há algo que se perde ao sair: num WOD novo, qualquer mudança; num rascunho gravado, o que difere do que está no servidor. */
  const unsaved = id === null ? signature(draft, formats) !== openedAs : dirty;
  const guard = useLeaveGuard(unsaved);

  useEffect(() => { if (atOpen && signature(atOpen.draft, formats) === openedAs) clearLocalDraft(wodId); }, [atOpen, formats, openedAs, wodId]); // cópia igual não serve
  useEffect(() => { if (unsaved) saveLocalDraft(id, draft); }, [unsaved, id, draft]);
  useEffect(() => (focusTick === 0 ? undefined : focusFirstError(formRef.current)), [focusTick]);
  useEffect(() => { // depois de subir ou descer, o foco fica no mesmo botão
    if (pendingFocus.current) document.getElementById(pendingFocus.current)?.focus();
    pendingFocus.current = null;
  }, [draft]);
  const messagesByPath = useMemo(() => {
    const map = new Map<string, string>();
    for (const v of violations) if ((showAll || isLive(draft, v)) && !map.has(v.path)) map.set(v.path, violationText(v.rule, v.path, draft, formats));
    for (const v of serverErrors) map.set(v.path, violationText(v.rule, v.path, draft, formats));
    return map;
  }, [violations, serverErrors, showAll, draft, formats]);
  const at = (path: string) => messagesByPath.get(path);

  const nameById = useMemo(() => new Map(draft.blocks.flatMap((b) => b.movements.map((x) => [x.exerciseId, x.exerciseName] as const))), [draft]);
  const footer = trioFooterPreview(draft, (x) => nameById.get(x) ?? '');
  const equipmentName = (code: string) => meta.equipment.find((e) => e.code === code)?.namePt ?? code;
  const fmt = formats.find((f) => f.code === draft.format);

  const edit = (fn: (d: WodDraft) => WodDraft) => { setDraft(fn); setServerErrors([]); setMessage(null); setProblem(null); setPubError(null); };
  const setBlock = (bi: number, patch: Partial<BlockDraft>) => edit((d) => ({ ...d, blocks: d.blocks.map((b, i) => (i === bi ? { ...b, ...patch } : b)) }));
  const setMove = (bi: number, mi: number, patch: Partial<MovementDraft>) => edit((d) => ({
    ...d, blocks: d.blocks.map((b, i) => (i !== bi ? b : { ...b, movements: b.movements.map((x, j) => (j === mi ? { ...x, ...patch } : x)) })),
  }));

  /** Grava o rascunho (cria ou troca a estrutura inteira). Devolve o WOD confirmado ou o texto do erro. */
  async function persist(): Promise<{ wod: Wod } | { text: string }> {
    const body = toRequest(draft, formats);
    const r = await saveWod(id, body);
    if (r.ok) {
      clearLocalDraft(id);
      clearLocalDraft(r.wod.id);
      setId(r.wod.id);
      setBase(comparable(body));
      return { wod: r.wod };
    }
    setServerErrors(r.violations);
    if (r.violations.length > 0) setFocusTick((n) => n + 1);
    return { text: wodErrorText(r) };
  }

  async function save() {
    if (busy) return;
    setMessage(null); setProblem(null); setShowAll(true);
    if (violations.length > 0) { setProblem(m.fixToSave); setFocusTick((n) => n + 1); return; }
    setBusy(true);
    const wasNew = id === null;
    const r = await persist();
    if ('text' in r) setProblem(r.text);
    else if (wasNew) { guard.release(); onCreated(r.wod); }
    else {
      setMessage(m.saved);
      const d = await loadDetail(r.wod.id); // as sugestões dependem do que foi gravado
      if (d.ok) { setConversions(d.data.conversions); setIgnored(new Set()); }
    }
    setBusy(false);
  }

  async function confirmPublish() {
    if (pubBusy) return;
    setPubBusy(true); setPubError(null);
    let target = id;
    if (dirty) {
      const r = await persist();
      if ('text' in r) { setPubError(r.text); setPubBusy(false); return; }
      target = r.wod.id;
    }
    const cohortId = draft.cohortId === '' ? null : draft.cohortId;
    const key = holder.keyFor({ wodId: target, cohortId }); // a mesma chave vale enquanto o pedido for o mesmo
    const r = await publishWod(target!, cohortId, key);
    setPubBusy(false);
    if (r.ok) { holder.done(); clearLocalDraft(target); guard.release(); onPublished(r.data); return; }
    // Rede, servidor, limite e "em andamento" podem ter gravado: a próxima tentativa reenvia a mesma chave. Resposta definitiva pede chave nova.
    if (!(r.status === 0 || r.status >= 500 || r.status === 429 || r.code === 'IDEMPOTENCY_IN_PROGRESS')) holder.done();
    setPubError(wodErrorText(r));
  }

  const shift = (key: string, dir: 'up' | 'down', fn: (d: WodDraft) => WodDraft) => { pendingFocus.current = moveId(key, dir); edit(fn); };
  const restore = () => { if (restorable) edit(() => withFreshKeys(restorable.draft)); setRestorable(null); };
  const dropRestorable = () => { clearLocalDraft(id); setRestorable(null); };

  const hintFor = (bi: number, mi: number, x: MovementDraft) => conversions.filter((c) => c.blockPosition === bi + 1 && c.movementPosition === mi + 1
    && c.exerciseId === x.exerciseId && !ignored.has(`${bi + 1}:${mi + 1}:${c.missingEquipment}`));

  return (
    <form ref={formRef} noValidate onSubmit={(e) => { e.preventDefault(); void save(); }} className="space-y-5">
      {guard.asking && <LeavePrompt logout={guard.logout} onStay={guard.stay} onLeave={guard.leave} />}
      {restorable && (
        <div role="region" aria-labelledby="wod-restore-title" className="space-y-2 rounded border-2 border-amber-800 p-3">
          <p id="wod-restore-title" className="font-semibold">{m.restoreTitle}</p>
          <p className="text-sm">{m.restoreHelp}</p>
          <div className="flex flex-wrap gap-2">
            <button type="button" className={primaryClass} onClick={restore}>{m.restore}</button>
            <button type="button" className={btnClass} onClick={dropRestorable}>{m.restoreDrop}</button>
          </div>
        </div>
      )}
      <Field label={m.title} value={draft.title} maxLength={80} autoComplete="off" required error={at('title')} onChange={(e) => edit((d) => ({ ...d, title: e.target.value }))} />
      <div>
        <label htmlFor="wod-format" className="block text-sm font-medium">{m.format}</label>
        <select id="wod-format" className={selectClass} value={draft.format} aria-invalid={at('format') ? true : undefined} onChange={(e) => edit((d) => ({ ...d, format: e.target.value }))}>
          {draft.format === '' && <option value="">{m.choose}</option>}
          {formats.map((f) => <option key={f.code} value={f.code}>{f.labelPt}</option>)}
        </select>
        {at('format') && <p role="alert" className={errorClass}>{at('format')}</p>}
      </div>
      {fmt?.params.map((p) => (
        <Field key={`${fmt.code}-${p.name}`} label={messages.wods.paramLabel[p.name] ?? p.name} hint={m.paramRange(p.min, p.max)} type="text" inputMode="numeric" autoComplete="off" maxLength={3}
          value={draft.params[p.name] ?? ''} error={at(`formatParams.${p.name}`)} onChange={(e) => edit((d) => ({ ...d, params: { ...d.params, [p.name]: e.target.value } }))} />
      ))}
      <Field label={m.timeCap} hint={m.timeCapHint} type="text" inputMode="numeric" autoComplete="off" maxLength={3} value={draft.timeCapMin} error={at('timeCapSec')}
        onChange={(e) => edit((d) => ({ ...d, timeCapMin: e.target.value }))} />
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label htmlFor="wod-modality" className="block text-sm font-medium">{m.modality}</label>
          <select id="wod-modality" className={selectClass} value={draft.modality} onChange={(e) => edit((d) => ({ ...d, modality: e.target.value as Modality }))}>
            {(['solo', 'pair', 'trio'] as const).map((k) => <option key={k} value={k}>{messages.wods.modality[k]}</option>)}
          </select>
        </div>
        {draft.modality === 'pair' && (
          <div>
            <label htmlFor="wod-split" className="block text-sm font-medium">{m.pairSplit}</label>
            <select id="wod-split" className={selectClass} value={draft.pairSplit} aria-invalid={at('pairSplit') ? true : undefined} onChange={(e) => edit((d) => ({ ...d, pairSplit: e.target.value as WodDraft['pairSplit'] }))}>
              <option value="">{m.choose}</option>
              <option value="alternate">{m.pairAlternate}</option>
              <option value="free">{m.pairFree}</option>
            </select>
            {at('pairSplit') && <p role="alert" className={errorClass}>{at('pairSplit')}</p>}
          </div>
        )}
      </div>
      {footer && <p role="status" className="text-sm font-medium">{m.footerPreview(footer)}</p>}
      <div>
        <label htmlFor="wod-cohort" className="block text-sm font-medium">{m.cohort}</label>
        <select id="wod-cohort" className={selectClass} value={draft.cohortId} onChange={(e) => edit((d) => ({ ...d, cohortId: e.target.value, cohortName: cohortList.find((c) => c.id === e.target.value)?.name ?? d.cohortName }))}>
          <option value="">{messages.wods.wholeTeam}</option>
          {draft.cohortId !== '' && !cohortList.some((c) => c.id === draft.cohortId) && <option value={draft.cohortId}>{draft.cohortName}</option>}
          {cohortList.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
      </div>
      <div>
        <label htmlFor="wod-notes" className="block text-sm font-medium">{m.notes}</label>
        <textarea id="wod-notes" rows={3} maxLength={300} className={fieldClass} value={draft.notes} aria-describedby="wod-notes-hint wod-notes-pdf" onChange={(e) => edit((d) => ({ ...d, notes: e.target.value }))} />
        <p id="wod-notes-hint" className="mt-1 text-sm">{m.notesHint}</p>
        <p id="wod-notes-pdf" className="mt-1 text-sm font-medium">{m.notesPdf}</p>
      </div>

      <h2 className="text-lg font-semibold">{m.blocksTitle}</h2>
      {at('blocks') && <p role="alert" className={errorClass}>{at('blocks')}</p>}
      {draft.blocks.map((b, bi) => (
        <section key={b.key} aria-label={m.blockN(bi + 1)} className="min-w-0 space-y-3 rounded border border-gray-500 p-3">
          <h3 className="font-semibold">{m.blockN(bi + 1)}</h3>
          {draft.blocks.length > 1 && (
            <div className="flex flex-wrap gap-3">
              <MoveButton id={moveId(b.key, 'up')} label={m.moveUp(m.blockWhat(bi + 1))} short={m.moveUpShort} can={bi > 0} onMove={() => shift(b.key, 'up', (d) => moveBlock(d, bi, -1))} />
              <MoveButton id={moveId(b.key, 'down')} label={m.moveDown(m.blockWhat(bi + 1))} short={m.moveDownShort} can={bi < draft.blocks.length - 1}
                onMove={() => shift(b.key, 'down', (d) => moveBlock(d, bi, 1))} />
            </div>
          )}
          <Field label={m.blockTitle} value={b.title} maxLength={60} autoComplete="off" onChange={(e) => setBlock(bi, { title: e.target.value })} />
          <Field label={m.blockDescription} value={b.description} maxLength={200} autoComplete="off" onChange={(e) => setBlock(bi, { description: e.target.value })} />
          {b.movements.map((x, mi) => (
            <MovementRow key={x.key} blockNo={bi + 1} movementNo={mi + 1} value={x} canRemove={b.movements.length > 1}
              errors={(field) => at(field === '' ? movementPath(bi, mi) : `${movementPath(bi, mi)}.${field}`)} hints={hintFor(bi, mi, x)} equipmentName={equipmentName}
              onChange={(patch) => setMove(bi, mi, patch)} onIgnore={(c) => setIgnored((s) => new Set(s).add(`${bi + 1}:${mi + 1}:${c.missingEquipment}`))}
              onRemove={() => setBlock(bi, { movements: b.movements.filter((_, j) => j !== mi) })}
              move={{
                canUp: mi > 0, canDown: mi < b.movements.length - 1, idOf: (dir) => moveId(x.key, dir),
                onUp: () => shift(x.key, 'up', (d) => moveMovement(d, bi, mi, -1)), onDown: () => shift(x.key, 'down', (d) => moveMovement(d, bi, mi, 1)),
              }} />
          ))}
          <div className="flex flex-wrap gap-3">
            <button type="button" className={btnClass} disabled={b.movements.length >= MAX_PER_BLOCK}
              onClick={() => setBlock(bi, { movements: [...b.movements, newMovement()] })}>{m.addMovement(bi + 1)}</button>
            {draft.blocks.length > 1 && <button type="button" className={btnClass} onClick={() => edit((d) => ({ ...d, blocks: d.blocks.filter((_, i) => i !== bi) }))}>{m.removeBlock(bi + 1)}</button>}
          </div>
        </section>
      ))}
      {draft.blocks.length < MAX_BLOCKS && <button type="button" className={btnClass} onClick={() => edit((d) => ({ ...d, blocks: [...d.blocks, newBlock()] }))}>{m.addBlock}</button>}

      {problem && <p role="alert" className={errorClass}>{problem}</p>}
      {message && <p role="status" className="text-sm font-medium">{message}</p>}
      {violations.length > 0 && <p id="wod-fix" className="text-sm">{m.fix(violations.length)}</p>}
      {violations.length === 0 && dirty && id !== null && <p className="text-sm">{m.unsaved}</p>}
      {open ? (
        <PublishDialog cohorts={cohortList} cohortId={draft.cohortId} cohortName={draft.cohortName} dirty={dirty} busy={pubBusy} error={pubError} onConfirm={() => { void confirmPublish(); }}
          onCohortChange={(cid, name) => edit((d) => ({ ...d, cohortId: cid, cohortName: name }))} onCancel={() => { setOpen(false); setPubError(null); }} />
      ) : (
        <div className="flex flex-wrap gap-3">
          <button type="submit" className={btnClass} disabled={busy}>{busy ? m.saving : m.save}</button>
          <button type="button" className={primaryClass} disabled={busy || violations.length > 0} aria-describedby={violations.length > 0 ? 'wod-fix' : undefined} onClick={() => setOpen(true)}>{m.publish}</button>
        </div>
      )}
    </form>
  );
}
