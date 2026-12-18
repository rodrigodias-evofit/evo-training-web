# evo-training-web

Web do Evo-Training para treinador e administrador (Next.js 16.5.1). A web só fala com a API, por meio do intermediário `/bff/[...path]`. O navegador nunca recebe o token: ele fica no cookie `__Host-evo_session` em produção (`HttpOnly`, `Secure`, `SameSite=Lax`, `Path=/`, sem `Domain`) e `evo_session` fora de produção.

## Requisitos
Node 24.24.0 e Yarn 4.19.0 (Corepack).

## Comandos
- `yarn dev`: abre `http://localhost:4311/login`.
- `yarn lint`, `yarn typecheck`, `yarn test`, `yarn build`.
- `yarn e2e`: Playwright contra a build de produção e o servidor falso `e2e/mock-api.mjs` (porta 4317). Rode `yarn build` antes. Login de teste: `aluno@exemplo.test` / `senha-de-teste-10`.
- `yarn api:types`: gera `src/api/schema.d.ts` a partir de `contract/openapi.json`. `yarn contract:check` reprova diferença.
- `scripts/verificar [--fast|--full]`: porta de saída. Chame sem `heavy` por fora.

## Variáveis (`.env.example`)
`API_BASE_URL` (padrão `http://127.0.0.1:4310`) e `COOKIE_SECURE`. Em produção (`NODE_ENV=production`, que é o caso de `next start`) o cookie é sempre `Secure`, e o servidor não sobe com `COOKIE_SECURE=false`. Fora de produção o cookie só leva `Secure` com `COOKIE_SECURE=true`. O Chromium aceita cookie `Secure` em `http://127.0.0.1`, então o e2e roda em produção sem HTTPS.

## Estrutura
Áreas de negócio ficam em `src/features/<área>`. Só `src/features/<área>/index.ts` é público. `src/features/**` não importa `src/app/**` (`yarn check:boundaries`).

## Segurança
O BFF só aceita requisições da mesma origem, exige `Content-Type: application/json` nas escritas e repassa `idempotency-key`, `if-match` e `x-request-id` (ida) e `etag`, `retry-after` e `x-request-id` (volta). A CSP não tem `script-src`; veja os desvios no relatório da história HIST-ET-003.
