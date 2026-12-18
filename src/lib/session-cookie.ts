// Nome e atributos do cookie da sessão. Sem `next/headers`: o proxy também usa este arquivo.

const production = () => process.env.NODE_ENV === 'production';

/**
 * Em produção o cookie se chama `__Host-evo_session`: o navegador só o aceita com Secure, Path=/ e sem Domain,
 * então um subdomínio não consegue gravar nem trocar a sessão. Fora de produção (desenvolvimento e testes) fica `evo_session`.
 */
export const sessionCookieName = (): string => (production() ? '__Host-evo_session' : 'evo_session');

/** Em produção é sempre Secure (a checagem de ambiente recusa COOKIE_SECURE=false). Fora dela, Secure só com COOKIE_SECURE=true. */
export const secureCookie = (): boolean => production() || process.env.COOKIE_SECURE === 'true';

/** Atributos da gravação e da remoção. A remoção precisa repetir Secure e Path=/, senão o navegador recusa apagar o `__Host-`. */
export const sessionCookieOptions = () => ({ httpOnly: true, secure: secureCookie(), sameSite: 'lax' as const, path: '/' });
