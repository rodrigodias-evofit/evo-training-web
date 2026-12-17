import { describe, expect, it } from 'vitest';
import { deviceLabelFrom } from './device-label';

const UA = {
  chromeMac: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  safariMac: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15',
  firefoxWin: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:133.0) Gecko/20100101 Firefox/133.0',
  edgeWin: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0',
  chromeAndroid: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36',
  safariIphone: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1',
  headless: 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) HeadlessChrome/131.0.0.0 Safari/537.36',
  chromeLinux: 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
};

describe('deviceLabelFrom (L-85)', () => {
  it('monta "Navegador no Sistema"', () => {
    expect(deviceLabelFrom(UA.chromeMac)).toBe('Chrome no Mac');
    expect(deviceLabelFrom(UA.safariMac)).toBe('Safari no Mac');
    expect(deviceLabelFrom(UA.firefoxWin)).toBe('Firefox no Windows');
    expect(deviceLabelFrom(UA.edgeWin)).toBe('Edge no Windows');
    expect(deviceLabelFrom(UA.chromeAndroid)).toBe('Chrome no Android');
    expect(deviceLabelFrom(UA.safariIphone)).toBe('Safari no iPhone');
    expect(deviceLabelFrom(UA.chromeLinux)).toBe('Chrome no Linux');
    expect(deviceLabelFrom(UA.headless)).toBe('Chrome no Linux');
  });
  it('sem User-Agent ou irreconhecível devolve undefined; só o sistema vira o próprio nome', () => {
    expect(deviceLabelFrom(null)).toBeUndefined();
    expect(deviceLabelFrom('')).toBeUndefined();
    expect(deviceLabelFrom('curl/8.0')).toBeUndefined();
    expect(deviceLabelFrom('(Windows NT 10.0)')).toBe('Windows');
  });
  it('nunca passa de 80 caracteres', () => {
    expect((deviceLabelFrom(UA.chromeMac) ?? '').length).toBeLessThanOrEqual(80);
  });
});
