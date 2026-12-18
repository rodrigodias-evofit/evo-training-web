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

/** Hosts aceitos na base da busca de vídeo. Hoje só o host do padrão (L-23). Outro host exige decisão e entra aqui. */
export const VIDEO_SEARCH_HOSTS: ReadonlySet<string> = new Set(['www.youtube.com']);

/**
 * A base vem da variável pública. Ela só vale com https, host da lista, sem usuário, senha ou porta,
 * e sem caractere que o navegador reescreveria (aspas, espaço, sinais de tag). Fora disso, vale o padrão (L-23).
 */
export function videoBaseUrl(value: string | undefined | null): string {
  if (!value) return DEFAULT_VIDEO_SEARCH_BASE_URL;
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return DEFAULT_VIDEO_SEARCH_BASE_URL;
  }
  const safe =
    url.protocol === 'https:' &&
    VIDEO_SEARCH_HOSTS.has(url.hostname) &&
    !url.username &&
    !url.password &&
    !url.port &&
    !url.hash &&
    url.href === value;
  return safe ? url.href : DEFAULT_VIDEO_SEARCH_BASE_URL;
}

/** Único caminho que monta o endereço do vídeo: base fixa mais a consulta codificada. Texto digitado nunca vira endereço. */
export const buildVideoSearchUrl = (baseUrl: string | undefined | null, query: string): string =>
  `${videoBaseUrl(baseUrl)}${encodeURIComponent(query)}`;

/** Endereço do vídeo de um exercício, com a base configurada em NEXT_PUBLIC_VIDEO_SEARCH_BASE_URL. */
export const videoUrl = (query: string): string => buildVideoSearchUrl(process.env.NEXT_PUBLIC_VIDEO_SEARCH_BASE_URL, query);
