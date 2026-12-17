import createClient from 'openapi-fetch';
import type { paths } from './schema';

export const client = createClient<paths>({
  baseUrl: process.env.API_BASE_URL ?? 'http://127.0.0.1:4310',
  headers: { 'X-Evo-Client': 'web/0.1.0' },
});
