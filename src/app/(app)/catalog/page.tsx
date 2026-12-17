import { CatalogList, parseFilters } from '@/features/catalog';
import { messages } from '@/lib/messages.pt-BR';

export default async function CatalogPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  return (
    <>
      <h1 className="mb-4 text-2xl font-semibold">{messages.catalog.title}</h1>
      <CatalogList initial={parseFilters(await searchParams)} />
    </>
  );
}
