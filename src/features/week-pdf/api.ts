import { apiBrowser } from '@/api/browser';
import type { components } from '@/api/schema';

export type PdfMeta = components['schemas']['PdfMeta'];
export type PdfProblem = components['schemas']['PdfProblem'];
export type PdfStatus = PdfMeta['status'];

/** Estados em que o servidor ainda trabalha. Só neles a tela consulta de novo. */
export const isWorking = (s: PdfStatus | undefined): boolean => s === 'pending' || s === 'rendering';

/** Rota 60 com meta=1: sempre 200 com o estado, inclusive `none`. */
export async function fetchPdfMeta(versionId: string): Promise<{ data?: PdfMeta; error?: unknown; response: Response }> {
  const r = await apiBrowser.GET('/v1/week-versions/{versionId}/pdf', { params: { path: { versionId }, query: { meta: '1' } } });
  return { data: r.data as PdfMeta | undefined, error: r.error, response: r.response }; // o contrato lista também o arquivo; com meta=1 vem sempre JSON
}

/** Rota 59: pede um PDF novo. A mesma chave não duplica o pedido. */
export const requestPdf = (versionId: string, key: string) =>
  apiBrowser.POST('/v1/week-versions/{versionId}/pdf', { params: { path: { versionId }, header: { 'Idempotency-Key': key } }, body: {} });

/** Rota 57: cria o rascunho da próxima versão. */
export const createNewVersion = (versionId: string, key: string) =>
  apiBrowser.POST('/v1/week-versions/{versionId}/new-version', { params: { path: { versionId }, header: { 'Idempotency-Key': key } }, body: {} });

/** Endereço do arquivo no intermediário (/bff troca para /v1 da API). */
export const pdfDownloadUrl = (versionId: string) => `/bff/week-versions/${versionId}/pdf`;
