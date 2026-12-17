'use client';
import { useState, type FormEvent } from 'react';
import { apiBrowser } from '@/api/browser';
import type { components } from '@/api/schema';
import { LoadView, useLoad } from '@/features/auth';
import { messages } from '@/lib/messages.pt-BR';
import { DEFAULT_ACCENT, applyAccent, evaluateTheme, normalizeHex } from '@/lib/theme';
import { attempt, errorText } from './api-call';
import { Field } from './field';
import { btnClass, errorClass, primaryClass } from './ui';

type Team = components['schemas']['TeamResponse'];
const m = messages.team;

/** Amostra em SVG: o atributo `fill` não é bloqueado pela CSP (o atributo `style` é, L-75). */
function Sample({ hex }: { hex: string }) {
  const fg = evaluateTheme(hex).textColor === 'white' ? '#FFFFFF' : '#000000';
  return (
    <svg role="img" aria-label={`${m.sample}: ${hex}`} viewBox="0 0 240 48" className="h-12 w-full max-w-60 rounded">
      <rect width="240" height="48" rx="6" fill={hex} />
      <text x="120" y="29" textAnchor="middle" fontSize="14" fill={fg}>{m.sampleButton}</text>
    </svg>
  );
}

function Form({ team, onSaved }: { team: Team; onSaved: (t: Team) => void }) {
  const saved = normalizeHex(team.accentHex) ?? DEFAULT_ACCENT;
  const [name, setName] = useState(team.name);
  const [colorText, setColorText] = useState(team.accentHex ?? '');
  const [errors, setErrors] = useState<{ name?: string; color?: string; form?: string }>({});
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const typed = normalizeHex(colorText);
  const preview = typed ?? saved;
  const live = typed && !evaluateTheme(typed).ok ? m.lowContrast : null; // aviso ao lado da cor; a API decide
  const colorError = errors.color ?? live ?? (colorText.trim() !== '' && !typed ? m.colorFormat : null);

  async function save(next: { accentHex?: string | null }) {
    const body: { name?: string; accentHex?: string | null } = { ...next };
    if (name.trim() !== team.name) body.name = name.trim();
    if (Object.keys(body).length === 0) { setNote(m.nothingToSave); return; }
    setBusy(true);
    const r = await attempt(() => apiBrowser.PATCH('/v1/team', { body }));
    setBusy(false);
    if (r.ok) {
      setErrors({});
      setNote(m.saved);
      setColorText(r.data.accentHex ?? '');
      onSaved(r.data);
      applyAccent(r.data.accentHex); // sem recarregar: a CSP bloqueia trocar o <style nonce> na página aberta
      return;
    }
    setNote(null);
    if (r.code === 'THEME_LOW_CONTRAST') setErrors({ color: m.lowContrast });
    else if (r.code === 'CONFLICT') setErrors({ name: m.nameTaken });
    else setErrors({ form: errorText(r) });
  }

  function submit(ev: FormEvent) {
    ev.preventDefault();
    if (busy) return;
    setNote(null);
    const e: typeof errors = {};
    if (!name.trim()) e.name = m.nameRequired;
    const trimmed = colorText.trim();
    let accent: string | null | undefined;
    if (trimmed === '') accent = team.accentHex === null ? undefined : null;
    else if (!typed) e.color = m.colorFormat;
    else if (!evaluateTheme(typed).ok) e.color = m.lowContrast; // não envia a cor sem contraste
    else accent = typed === team.accentHex ? undefined : typed;
    setErrors(e);
    if (e.name || e.color) { document.getElementById(e.name ? 'team-name' : 'team-color')?.focus(); return; }
    void save(accent === undefined ? {} : { accentHex: accent });
  }

  return (
    <form onSubmit={submit} className="max-w-md space-y-5" noValidate>
      {errors.form && <p role="alert" className={errorClass}>{errors.form}</p>}
      <Field id="team-name" label={m.name} name="name" required maxLength={80} value={name} error={errors.name} onChange={(e) => setName(e.target.value)} />
      <div>
        <label htmlFor="team-color" className="block text-sm font-medium">{m.colorText}</label>
        <div className="mt-1 flex items-stretch gap-3">
          <input id="team-picker" type="color" aria-label={m.colorPicker} value={preview.toLowerCase()} onChange={(e) => setColorText(e.target.value.toUpperCase())}
            className="h-11 min-h-11 w-14 shrink-0 cursor-pointer rounded border border-gray-500 p-1 focus-visible:outline-2 focus-visible:outline-offset-2" />
          <input id="team-color" name="accentHex" inputMode="text" autoComplete="off" spellCheck={false} maxLength={7} placeholder={DEFAULT_ACCENT}
            value={colorText} onChange={(e) => setColorText(e.target.value)} aria-invalid={colorError ? true : undefined}
            aria-describedby={colorError ? 'team-color-err' : undefined}
            className="block min-h-11 w-full rounded border border-gray-500 px-3 py-2 font-mono focus-visible:outline-2 focus-visible:outline-offset-2 aria-[invalid=true]:border-red-800" />
        </div>
        {colorError && <p id="team-color-err" role="alert" className={errorClass}>{colorError}</p>}
      </div>
      <Sample hex={preview} />
      <p className="text-sm">{m.timezone}: {team.timezone}</p>
      <div className="flex flex-col gap-3 sm:flex-row">
        <button type="submit" disabled={busy} className={primaryClass}>{busy ? messages.form.saving : m.save}</button>
        <button type="button" disabled={busy} className={btnClass} onClick={() => { setColorText(''); setErrors((x) => ({ ...x, color: undefined })); }}>{m.useDefault}</button>
      </div>
      {note && <p role="status" className="text-sm font-medium">{note}</p>}
    </form>
  );
}

export function TeamSettings() {
  const { state, reload, slow } = useLoad(() => apiBrowser.GET('/v1/team'));
  const [saved, setSaved] = useState<Team | null>(null); // a equipe como a API a devolveu depois de salvar
  return (
    <LoadView state={state} slow={slow} reload={() => { void reload(); }}>
      {(team) => <Form team={saved ?? team} onSaved={setSaved} />}
    </LoadView>
  );
}
