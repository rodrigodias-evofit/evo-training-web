# Versões

## v0.1.0 | 17/12/2026 | Sprint 0, fundação

**Entrou**
- Tela de login, navegação base e seis estados de tela.
- Sessão em cookie HttpOnly. O token não chega ao JavaScript do navegador.
- Intermediário (`/bff`) com conferência de origem e de caminho. Política de conteúdo com nonce.

**Testes:** 42 testes e 7 no navegador. `scripts/verificar` terminou sem erro.

**Sem teste ou com limite conhecido**
- O login ainda fala com um servidor de teste. A API entrega o login na v0.2.0.
- Leitor de tela e contraste.
- A imagem Docker não foi construída.

**Como voltar:** Primeira versão: não há anterior.
