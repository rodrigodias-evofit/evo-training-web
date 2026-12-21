import { cache } from 'react';
import { apiServer } from '@/api/server';

// O layout e a página usam a mesma resposta apenas durante esta requisição.
export const currentUser = cache(async () => {
  try {
    return await (await apiServer()).GET('/v1/me');
  } catch {
    return undefined;
  }
});
