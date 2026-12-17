import { describe, expect, it } from 'vitest';
import { buildVideoSearchUrl, DEFAULT_VIDEO_SEARCH_BASE_URL, isValidVideoQuery, normalizeVideoQuery, videoBaseUrl } from './video-query';

describe('consulta de vídeo', () => {
  it('normaliza como a API: sem entidade, acento e símbolo, em minúsculas, com " execucao" no fim', () => {
    expect(normalizeVideoQuery('Remada Exemplo')).toBe('remada exemplo execucao');
    expect(normalizeVideoQuery('Agachamento &amp; Salto  Ação!')).toBe('agachamento salto acao execucao');
    expect(normalizeVideoQuery('back squat execucao')).toBe('back squat execucao');
  });
  it('só aceita letras sem acento, números e espaços, terminando em " execucao"', () => {
    expect(isValidVideoQuery('front squat execucao')).toBe(true);
    for (const bad of ['front squat & execucao', 'Agachamento execucao', 'ab execucao', 'front squat']) expect(isValidVideoQuery(bad)).toBe(false);
  });
});

describe('endereço do vídeo', () => {
  it('sem base, usa a busca padrão e codifica a consulta', () => {
    expect(buildVideoSearchUrl(undefined, 'back squat execucao')).toBe(`${DEFAULT_VIDEO_SEARCH_BASE_URL}back%20squat%20execucao`);
    expect(buildVideoSearchUrl('', 'x')).toBe(`${DEFAULT_VIDEO_SEARCH_BASE_URL}x`);
  });
  it('só aceita base com https; qualquer outro valor volta ao padrão', () => {
    expect(videoBaseUrl('https://busca.exemplo.test/?q=')).toBe('https://busca.exemplo.test/?q=');
    for (const bad of ['http://busca.exemplo.test/?q=', 'javascript:alert(1)', '//busca.exemplo.test/', 'https://a b']) expect(videoBaseUrl(bad)).toBe(DEFAULT_VIDEO_SEARCH_BASE_URL);
  });
  it('texto na consulta não escapa para o endereço', () => {
    const url = buildVideoSearchUrl(null, 'a&b=c#d/../');
    expect(url.startsWith(DEFAULT_VIDEO_SEARCH_BASE_URL)).toBe(true);
    expect(new URL(url).host).toBe('www.youtube.com');
    expect(url.slice(DEFAULT_VIDEO_SEARCH_BASE_URL.length)).not.toMatch(/[&#/]/);
  });
});
