/** Tempo limite da ida à API pelo /bff. Vale até o fim do corpo da resposta, então arquivos grandes ganham mais tempo. */
export const UPSTREAM_TIMEOUT_MS = 30_000;
/** Exportação (CSV da auditoria, ZIP dos dados) e PDF (semana e WOD): o arquivo pode demorar mais para chegar inteiro. */
export const UPSTREAM_LONG_TIMEOUT_MS = 120_000;

const LONG = [/^audit\/export\.csv$/, /^(week-versions|wods)\/[^/]+\/pdf$/, /^me\/exports\/[^/]+\/download$/];

/** `path` é o caminho já conferido, sem `/v1/` e sem consulta (por exemplo `wods/<id>/pdf`). */
export const upstreamTimeoutMs = (path: string): number => (LONG.some((r) => r.test(path)) ? UPSTREAM_LONG_TIMEOUT_MS : UPSTREAM_TIMEOUT_MS);
