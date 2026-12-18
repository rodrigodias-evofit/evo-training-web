import type { components } from '@/api/schema';
import { apiServer } from '@/api/server';
import { messages } from '@/lib/messages.pt-BR';

export type Notice = components['schemas']['NoticeDto'];
const m = messages.privacyNotice;
const link = 'inline-flex min-h-11 min-w-11 items-center underline focus-visible:outline-2 focus-visible:outline-offset-2';

/** `AAAA-MM-DD` vira `DD/MM/AAAA` sem passar por fuso (a data do contrato não tem hora). */
export const formatNoticeDate = (day: string): string => {
  const p = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day);
  return p ? `${p[3]}/${p[2]}/${p[1]}` : day;
};

/**
 * Lê o aviso na API (rota 103, pública). O pedido sai do servidor da web sem Authorization: o token da sessão,
 * se houver, não vai para uma rota pública. Devolve null se a API falhar.
 */
export async function loadNotice(): Promise<Notice | null> {
  try {
    const r = await (await apiServer(null)).GET('/v1/privacy/notice');
    return r.data ?? null;
  } catch {
    return null;
  }
}

/** Texto do aviso, com o nome e o e-mail do encarregado. Sem evento: roda no servidor. */
export function PrivacyNotice({ notice }: { notice: Notice }) {
  return (
    <article className="space-y-6">
      <header>
        <h1 className="text-2xl font-semibold">{m.title}</h1>
        <p className="mt-1 text-sm">{m.version(notice.version, formatNoticeDate(notice.updatedAt))}</p>
      </header>
      <section aria-labelledby="aviso-encarregado" className="rounded border border-gray-300 p-4">
        <h2 id="aviso-encarregado" className="text-lg font-semibold">{m.contactTitle}</h2>
        <p className="mt-1 text-sm">{m.contactIntro}</p>
        <p className="mt-2 font-medium">{notice.contact.name}</p>
        <p><a href={`mailto:${notice.contact.email}`} className={link}>{notice.contact.email}</a></p>
      </section>
      {notice.sections.map((s, i) => (
        <section key={i} aria-labelledby={`aviso-secao-${i}`}>
          <h2 id={`aviso-secao-${i}`} className="text-lg font-semibold">{s.title}</h2>
          <p className="mt-1 whitespace-pre-line">{s.body}</p>
        </section>
      ))}
      <section aria-labelledby="aviso-autorizacoes">
        <h2 id="aviso-autorizacoes" className="text-lg font-semibold">{m.consentsTitle}</h2>
        <dl className="mt-2 space-y-2">
          {notice.consents.map((c) => (
            <div key={c.kind}>
              <dt className="font-medium">{c.label}</dt>
              <dd className="text-sm">{c.description}</dd>
            </div>
          ))}
        </dl>
      </section>
    </article>
  );
}

/** API fora do ar: avisa e oferece recarregar a página (link simples, sem JavaScript). */
export function NoticeUnavailable() {
  return (
    <div role="alert" className="mx-auto max-w-md p-6 text-center">
      <h1 className="text-2xl font-semibold">{m.title}</h1>
      <p className="mt-2 text-sm">{m.unavailable}</p>
      <p className="mt-4"><a href="/privacy/notice" className={link}>{m.retry}</a></p>
    </div>
  );
}
