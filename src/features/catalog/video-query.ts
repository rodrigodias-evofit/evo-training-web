/** Consulta e link de vídeo. Repete a regra da API (função do contrato); a API é a autoridade. */
export const DEFAULT_VIDEO_SEARCH_BASE_URL = 'https://www.youtube.com/results?search_query=';
const VIDEO_QUERY_RE = /^[a-z0-9 ]{3,80} execucao$/;
const ENTITIES: Record<string, string> = { '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#39;': "'", '&nbsp;': ' ' };

export const isValidVideoQuery = (q: string): boolean => !q.includes('&') && VIDEO_QUERY_RE.test(q);

/** Tira entidades HTML, acentos e símbolos, passa para minúsculas, junta espaços e acrescenta " execucao". */
export function normalizeVideoQuery(raw: string): string {
  let s = raw;
  for (const [k, v] of Object.entries(ENTITIES)) s = s.split(k).join(v);
  s = s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
  if (!s.endsWith(' execucao') && s !== 'execucao') s = `${s} execucao`;
  return s;
}

/** A base vem da variável pública e só vale com https; sem valor ou com valor suspeito, vale o padrão (L-23). */
export function videoBaseUrl(value: string | undefined | null): string {
  return value && /^https:\/\/[^\s]+$/.test(value) ? value : DEFAULT_VIDEO_SEARCH_BASE_URL;
}

/** Único caminho que monta o endereço do vídeo: base fixa mais a consulta codificada. Texto digitado nunca vira endereço. */
export const buildVideoSearchUrl = (baseUrl: string | undefined | null, query: string): string =>
  `${videoBaseUrl(baseUrl)}${encodeURIComponent(query)}`;

/** Endereço do vídeo de um exercício, com a base configurada em NEXT_PUBLIC_VIDEO_SEARCH_BASE_URL. */
export const videoUrl = (query: string): string => buildVideoSearchUrl(process.env.NEXT_PUBLIC_VIDEO_SEARCH_BASE_URL, query);
