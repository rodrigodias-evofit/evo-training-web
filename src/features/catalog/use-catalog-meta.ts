'use client';
import { apiBrowser } from '@/api/browser';
import { useLoad } from '@/features/auth';
import type { CatalogMeta } from './types';

/** Padrões e equipamentos para filtros, formulário e nomes. */
export const useCatalogMeta = () => useLoad<CatalogMeta>(() => apiBrowser.GET('/v1/catalog/meta'));
