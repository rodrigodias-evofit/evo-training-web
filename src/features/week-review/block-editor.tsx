'use client';
import { useState } from 'react';
import { Field, btnClass, fieldClass, primaryClass, selectClass } from '@/features/shared';
import { messages } from '@/lib/messages.pt-BR';
import { BLOCK_KINDS, type BlockKind, type CatalogMetaFull, type DraftBlock, type FormatCode } from './types';

const m = messages.weekReview;
type Patch = Partial<Pick<DraftBlock, 'part' | 'kind' | 'title' | 'format' | 'formatParams' | 'description'>>;

/** Formulário do bloco, dentro do próprio cartão. Os formatos e as faixas dos parâmetros vêm do catálogo do método. */
export function BlockEditor({ block, parts, meta, onApply, onCancel }: { block: DraftBlock; parts: number; meta: CatalogMetaFull | null; onApply: (p: Patch) => void; onCancel: () => void }) {
  const [kind, setKind] = useState<BlockKind>(block.kind);
  const [part, setPart] = useState(block.part);
  const [title, setTitle] = useState(block.title ?? '');
  const [description, setDescription] = useState(block.description ?? '');
  const [format, setFormat] = useState<FormatCode | ''>(block.format ?? '');
  const [params, setParams] = useState<Record<string, string>>(() => Object.fromEntries(Object.entries(block.formatParams).map(([k, v]) => [k, v === null ? '' : String(v)])));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const spec = meta?.formats.find((f) => f.code === format);
  const apply = () => {
    const errs: Record<string, string> = {};
    const out: Record<string, number | null> = {};
    for (const p of spec?.params ?? []) {
      const t = (params[p.name] ?? '').trim();
      const n = /^\d+$/.test(t) ? Number(t) : NaN;
      if (!(n >= p.min && n <= p.max)) errs[p.name] = m.paramInvalid(p.min, p.max); else out[p.name] = n;
    }
    setErrors(errs);
    if (Object.keys(errs).length > 0) return;
    onApply({ kind, part, title: title.trim() === '' ? null : title, description: description.trim() === '' ? null : description, format: format === '' ? null : format, formatParams: out });
  };
  return (
    <form className="space-y-3 rounded border border-gray-500 p-3" onSubmit={(e) => { e.preventDefault(); apply(); }} aria-label={m.blockEdit}>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label htmlFor={`bk-${block.key}`} className="block text-sm font-medium">{m.blockKindField}</label>
          <select id={`bk-${block.key}`} className={selectClass} value={kind} onChange={(e) => setKind(e.target.value as BlockKind)}>
            {BLOCK_KINDS.map((k) => <option key={k} value={k}>{m.blockKind[k]}</option>)}
          </select>
        </div>
        <div>
          <label htmlFor={`bp-${block.key}`} className="block text-sm font-medium">{m.blockPart}</label>
          <select id={`bp-${block.key}`} className={selectClass} value={part} onChange={(e) => setPart(Number(e.target.value))}>
            {Array.from({ length: parts }, (_, i) => i + 1).map((n) => <option key={n} value={n}>{m.part(n)}</option>)}
          </select>
        </div>
      </div>
      <Field label={m.blockTitle} value={title} maxLength={60} onChange={(e) => setTitle(e.target.value)} />
      <div>
        <label htmlFor={`bf-${block.key}`} className="block text-sm font-medium">{m.blockFormat}</label>
        <select id={`bf-${block.key}`} className={selectClass} value={format} disabled={!meta} onChange={(e) => { setFormat(e.target.value as FormatCode | ''); setParams({}); }}>
          <option value="">{m.blockNoFormat}</option>
          {meta?.formats.map((f) => <option key={f.code} value={f.code}>{f.labelPt}</option>)}
        </select>
        {!meta && <p role="alert" className="mt-1 text-sm">{m.metaError}</p>}
      </div>
      {spec?.params.map((p) => (
        <Field key={p.name} label={m.paramName[p.name] ?? p.name} inputMode="numeric" value={params[p.name] ?? ''} error={errors[p.name]} hint={m.paramRange(p.min, p.max)}
          onChange={(e) => setParams((s) => ({ ...s, [p.name]: e.target.value }))} />
      ))}
      <div>
        <label htmlFor={`bd-${block.key}`} className="block text-sm font-medium">{m.blockDescription}</label>
        <textarea id={`bd-${block.key}`} rows={2} maxLength={200} className={fieldClass} value={description} onChange={(e) => setDescription(e.target.value)} />
      </div>
      <div className="flex flex-wrap gap-2">
        <button type="submit" className={primaryClass}>{m.blockApply}</button>
        <button type="button" className={btnClass} onClick={onCancel}>{m.blockCancel}</button>
      </div>
    </form>
  );
}
