import { isIP } from 'node:net';

export const CLIENT_VERSION = 'web/0.4.0';
const MIN_SECRET_BYTES = 32;

/**
 * Cabeçalhos que dizem à API quem chama (L-81). Todo pedido da web sai deste servidor, então a API veria um IP só
 * e os limites por IP valeriam para todos os usuários juntos. A chave prova que o IP veio daqui, e não do navegador.
 * O IP é o ÚLTIMO de `X-Forwarded-For`, escrito pelo nosso proxy: os anteriores podem ter sido inventados pelo cliente.
 */
export function identityHeaders(incoming: Headers): Record<string, string> {
  const base = { 'x-evo-client': CLIENT_VERSION };
  if (process.env.TRUST_PROXY !== 'true') return base;
  const secret = process.env.WEB_SHARED_SECRET ?? '';
  if (Buffer.byteLength(secret) < MIN_SECRET_BYTES) throw new Error('WEB_SHARED_SECRET precisa de pelo menos 32 bytes');
  const ip = incoming.get('x-forwarded-for')?.split(',').at(-1)?.trim() ?? '';
  return isIP(ip) === 0 ? base : { ...base, 'x-evo-client-ip': ip, 'x-evo-web-key': secret };
}
