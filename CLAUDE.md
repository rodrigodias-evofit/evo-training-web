# Evo-Training · Painel do treinador

O projeto usa Next.js. Leia o README e, quando existir, `../RETOMADA.md`. A interface segue o Ginga, modelo 7. Mantenha o texto do painel em `src/lib/messages.pt-BR.ts`.

## Fluxos do treinador

- A lista de equipamentos na ficha é compartilhada com o aluno. O aluno pode alterá-la no app. Antes de salvar, compare a ficha atual com os dados que estavam na tela para detectar uma edição concorrente. Uma lista vazia indica treino com peso corporal.
- Na revisão da semana, o treinador pode definir o descanso por exercício em segundos. O aluno pode ajustar esse intervalo durante o treino sem alterar a prescrição.
- O editor em `src/features/week-review` abre o catálogo, permite incluir exercícios em sequência e mostra quando falta equipamento. Preserve as alterações do rascunho ao navegar entre blocos.
- Em `src/features/sessions`, mantenha a distinção entre sessões abertas sem séries realizadas e treinos com registros.

## Verificação

O contrato vem de `evo-training-api`. Após mudanças, use `yarn contract:sync` e confira com `yarn contract:check`. Neste Mac, rode os comandos pesados pela fila `heavy`. Para a ficha, confira `src/features/athlete-profile/profile-states.spec.tsx` e `e2e/profile.spec.ts`. O Playwright usa um processo e uma API de teste. Confira se a porta do painel já está ocupada antes de iniciar.
