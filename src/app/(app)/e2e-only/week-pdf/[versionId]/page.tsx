import { notFound } from 'next/navigation';
import { PdfPanel } from '@/features/week-pdf';

/** Página só dos testes e2e: mostra o painel do PDF sozinho. Fora do e2e (E2E_PAGES diferente de 1) a rota não existe. */
export default async function E2eWeekPdfPage({ params }: { params: Promise<{ versionId: string }> }) {
  if (process.env.E2E_PAGES !== '1') notFound();
  const { versionId } = await params;
  return <PdfPanel key={versionId} versionId={versionId} />;
}
