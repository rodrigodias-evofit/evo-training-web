import { StateForbidden } from '@/components/states';
import { apiServer } from '@/api/server';
import { AuditLog, parseFilters } from '@/features/audit';
import { messages } from '@/lib/messages.pt-BR';

/** Só administrador consulta a auditoria. A API também recusa os outros papéis (403). */
export default async function AuditPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  let admin = false;
  try {
    admin = (await (await apiServer()).GET('/v1/me')).data?.roles.admin === true;
  } catch {
    admin = false;
  }
  if (!admin) return <StateForbidden />;
  return (
    <>
      <h1 className="mb-4 text-2xl font-semibold">{messages.audit.title}</h1>
      <AuditLog initial={parseFilters(await searchParams)} />
    </>
  );
}
