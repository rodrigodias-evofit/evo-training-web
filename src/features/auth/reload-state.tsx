'use client';
import { useRouter } from 'next/navigation';
import { StateError } from '@/components/states';

/** Erro ao carregar a conta no layout (API fora do ar). Tentar de novo refaz a requisição do servidor. */
export function ReloadState() {
  const router = useRouter();
  return <main id="conteudo" className="p-4"><StateError onRetry={() => router.refresh()} /></main>;
}
