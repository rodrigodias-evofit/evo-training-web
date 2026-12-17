const MAX = 80;

/** Navegador e sistema do `User-Agent`, por exemplo "Chrome no Mac". Devolve undefined se nada for reconhecido. */
export function deviceLabelFrom(userAgent: string | null | undefined): string | undefined {
  const ua = userAgent ?? '';
  if (!ua) return undefined;
  const browser = /\bEdgA?\/|EdgiOS\//.test(ua) ? 'Edge'
    : /\bOPR\/|\bOpera\b/.test(ua) ? 'Opera'
    : /\bFirefox\/|FxiOS\//.test(ua) ? 'Firefox'
    : /Chrome\/|CriOS\//.test(ua) ? 'Chrome'
    : /\bSafari\//.test(ua) ? 'Safari'
    : null;
  const os = /\biPhone\b/.test(ua) ? 'iPhone'
    : /\biPad\b/.test(ua) ? 'iPad'
    : /\bAndroid\b/.test(ua) ? 'Android'
    : /\bWindows\b/.test(ua) ? 'Windows'
    : /\bCrOS\b/.test(ua) ? 'ChromeOS'
    : /\bMacintosh\b|\bMac OS X\b/.test(ua) ? 'Mac'
    : /\bLinux\b|\bX11\b/.test(ua) ? 'Linux'
    : null;
  const label = browser && os ? `${browser} no ${os}` : (browser ?? os ?? undefined);
  return label?.slice(0, MAX);
}
