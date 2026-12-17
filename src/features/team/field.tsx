'use client';
import { useId, type ComponentPropsWithoutRef, type ReactNode } from 'react';
import { errorClass, fieldClass } from './ui';

type Props = Omit<ComponentPropsWithoutRef<'input'>, 'id'> & { label: string; error?: string | null; hint?: ReactNode; id?: string };

/** Rótulo, campo e erro ligados entre si (aria-describedby e aria-invalid). */
export function Field({ label, error, hint, id, className, ...input }: Props) {
  const auto = useId();
  const fid = id ?? auto;
  const describedBy = [error ? `${fid}-err` : null, hint ? `${fid}-hint` : null].filter(Boolean).join(' ') || undefined;
  return (
    <div>
      <label htmlFor={fid} className="block text-sm font-medium">{label}</label>
      <input id={fid} aria-invalid={error ? true : undefined} aria-describedby={describedBy} className={className ?? fieldClass} {...input} />
      {hint && <p id={`${fid}-hint`} className="mt-1 text-sm">{hint}</p>}
      {error && <p id={`${fid}-err`} role="alert" className={errorClass}>{error}</p>}
    </div>
  );
}
