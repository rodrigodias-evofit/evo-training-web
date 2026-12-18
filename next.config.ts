import type { NextConfig } from 'next';

// A Content-Security-Policy (com nonce por requisição) é definida em src/proxy.ts.
const config: NextConfig = {
  output: 'standalone',
  poweredByHeader: false,
  async headers() {
    // Páginas com código no endereço (convite e redefinição): sem Referer e sem cópia em cache.
    const secret = [
      { key: 'Referrer-Policy', value: 'no-referrer' },
      { key: 'Cache-Control', value: 'no-store' },
    ];
    return [{
      source: '/:path*',
      headers: [
        // Sem `preload` de propósito: entrar na lista de pré-carga do navegador depende do domínio do dono e é difícil de desfazer.
        { key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains' },
        // Janela aberta por outro site não fica com referência a esta (window.opener) nem divide o processo com ela.
        { key: 'Cross-Origin-Opener-Policy', value: 'same-origin' },
        { key: 'X-Content-Type-Options', value: 'nosniff' },
        { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
        { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
      ],
    }, { source: '/invite', headers: secret }, { source: '/invite/:path*', headers: secret }, { source: '/reset', headers: secret }];
  },
};
export default config;
