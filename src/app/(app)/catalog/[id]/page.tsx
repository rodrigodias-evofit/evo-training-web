import { CatalogDetail, parseFilters } from '@/features/catalog';

export default async function CatalogDetailPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { id } = await params;
  return <CatalogDetail key={id} id={id} filters={parseFilters(await searchParams)} />;
}
