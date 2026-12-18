'use client';
import { useId, useState, type ComponentPropsWithoutRef, type ReactNode } from 'react';
import { messages } from '@/lib/messages.pt-BR';
import { btnClass, errorClass, fieldClass } from './ui';

type Props = Omit<ComponentPropsWithoutRef<'input'>, 'id'> & { label: string; error?: string | null; hint?: ReactNode; id?: string };

/** Rótulo, campo e erro ligados entre si (aria-describedby e aria-invalid). */
export function Field({ label, error, hint, id, className, ...input }: Props) {
  const auto = useId();
  const fid = id ?? auto;
  const describedBy = [error ? `${fid}-err` : null, hint ? `${fid}-hint` : null].filter(Boolean).join(' ') || undefined;
  return (
    <div>
      <label htmlFor={fid} className="block text-sm font-medium">{label}</label>
      {input.type === 'password' ? (
        <PasswordInput id={fid} label={label} aria-invalid={error ? true : undefined} aria-describedby={describedBy} className={className ?? fieldClass} {...input} />
      ) : (
        <input id={fid} aria-invalid={error ? true : undefined} aria-describedby={describedBy} className={className ?? fieldClass} {...input} />
      )}
      {hint && <p id={`${fid}-hint`} className="mt-1 text-sm">{hint}</p>}
      {error && <p id={`${fid}-err`} role="alert" className={errorClass}>{error}</p>}
    </div>
  );
}

/**
 * Campo de senha com o botão "Mostrar" ao lado: quem digita confere o que escreveu antes de enviar.
 * O botão diz em palavra o que faz e não envia o formulário. A senha volta a ficar oculta quando a tela é aberta de novo.
 */
function PasswordInput({ id, label, className, ...input }: ComponentPropsWithoutRef<'input'> & { id: string; label: string }) {
  const [shown, setShown] = useState(false);
  const m = messages.form;
  return (
    <div className="mt-1 flex gap-2">
      <input id={id} {...input} type={shown ? 'text' : 'password'} className={`${(className ?? fieldClass).replace(/(^| )mt-1( |$)/, ' ')} min-w-0 flex-1`} />
      <button type="button" aria-controls={id} aria-label={`${shown ? m.hide : m.show}: ${label}`} onClick={() => setShown((on) => !on)} className={btnClass}>
        {shown ? m.hide : m.show}
      </button>
    </div>
  );
}
