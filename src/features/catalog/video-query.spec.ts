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
    expect(videoBaseUrl('https://www.youtube.com/results?search_query=')).toBe('https://www.youtube.com/results?search_query=');
    expect(videoBaseUrl('https://www.youtube.com/results?sp=EgIQAQ%3D%3D&search_query=')).toBe('https://www.youtube.com/results?sp=EgIQAQ%3D%3D&search_query=');
    for (const bad of ['http://busca.exemplo.test/?q=', 'javascript:alert(1)', '//busca.exemplo.test/', 'https://a b']) expect(videoBaseUrl(bad)).toBe(DEFAULT_VIDEO_SEARCH_BASE_URL);
  });
  it('texto na consulta não escapa para o endereço', () => {
    const url = buildVideoSearchUrl(null, 'a&b=c#d/../');
    expect(url.startsWith(DEFAULT_VIDEO_SEARCH_BASE_URL)).toBe(true);
    expect(new URL(url).host).toBe('www.youtube.com');
    expect(url.slice(DEFAULT_VIDEO_SEARCH_BASE_URL.length)).not.toMatch(/[&#/]/);
  });
});

describe('base da busca de vídeo (lista fixa de hosts)', () => {
  it('host fora da lista, mesmo com https, volta ao padrão', () => {
    for (const bad of [
      'https://busca.exemplo.test/?q=',
      'https://www.youtube.com.exemplo.test/results?search_query=',
      'https://youtube.com@exemplo.test/?q=',
      'https://exemplo.test/www.youtube.com/?q=',
      'https://m.youtube.com/results?search_query=',
    ]) expect(videoBaseUrl(bad)).toBe(DEFAULT_VIDEO_SEARCH_BASE_URL);
  });
  it('javascript:, data: e http: voltam ao padrão', () => {
    for (const bad of ['javascript:alert(1)//https://www.youtube.com/', 'JavaScript:alert(1)', 'data:text/html,<b>x</b>', 'http://www.youtube.com/results?search_query='])
      expect(videoBaseUrl(bad)).toBe(DEFAULT_VIDEO_SEARCH_BASE_URL);
  });
  it('aspas, espaço e sinais de tag voltam ao padrão, mesmo no host certo', () => {
    for (const bad of [
      'https://www.youtube.com/results?search_query="onmouseover="alert(1)',
      "https://www.youtube.com/results?search_query='x",
      'https://www.youtube.com/results?search_query=<script>',
      'https://www.youtube.com/results?search_query= x',
      ' https://www.youtube.com/results?search_query=',
    ]) expect(videoBaseUrl(bad)).toBe(DEFAULT_VIDEO_SEARCH_BASE_URL);
  });
  it('usuário, senha, porta e fragmento voltam ao padrão', () => {
    for (const bad of [
      `https://u:p${'@'}www.youtube.com/results?search_query=`, // usuário e senha na URL (montado assim para não parecer e-mail)
      'https://www.youtube.com:8443/results?search_query=',
      'https://www.youtube.com/results#search_query=',
    ]) expect(videoBaseUrl(bad)).toBe(DEFAULT_VIDEO_SEARCH_BASE_URL);
  });
  it('o link final usa a base da lista com a consulta codificada', () => {
    expect(buildVideoSearchUrl('https://busca.exemplo.test/?q=', 'front squat execucao')).toBe(`${DEFAULT_VIDEO_SEARCH_BASE_URL}front%20squat%20execucao`);
  });
});
