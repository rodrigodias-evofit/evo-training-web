# Ginga · modelo 7

O painel do treinador e a administração usam a paleta e as fontes do app do aluno. As capturas abaixo mostram dados de teste.

![Lista de alunos de um treinador](treinador.png)

| Aluno no celular | Administração no celular |
| --- | --- |
| ![Atalhos para sessões, ficha, refeições, álbum e medidas](aluno.png) | ![Configuração da equipe e acesso a usuários, convites e uso de IA](equipe.png) |

## Como aplicar o tema

- O [layout raiz](../../src/app/layout.tsx) carrega Archivo e Inter do próprio servidor. A [folha global](../../src/app/globals.css) concentra os valores do tema e os estilos compartilhados.
- O [menu](../../src/app/%28app%29/layout.tsx) mostra as opções de cada papel. A equipe escolhe a cor do marcador ao lado do nome. O verde continua reservado para ações, seleção e conclusão.
- Os [controles compartilhados](../../src/features/shared/ui.ts) definem os estilos dos botões e campos. A [tabela responsiva](../../src/features/shared/responsive-table.tsx) mostra cada linha como cartão em telas menores que 640 px.
- Use `gg-card` para uma superfície translúcida e `gg-focus` para o cartão principal em destaque. Use `gg-load` para a carga de um exercício. O gráfico de medidas marca a última leitura com um ponto amarelo de borda preta.
- O [teste de largura](../../e2e/viewport-360.spec.ts) e o [teste de alvos de toque](../../e2e/touch-targets.spec.ts) percorrem as rotas com dados simulados. O [teste de alunos](../../e2e/athletes.spec.ts) também mede o botão de nova tentativa após uma falha na consulta.
