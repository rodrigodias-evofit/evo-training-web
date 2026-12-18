# Versões

## v0.5.0 | 17/12/2026 | Sprint 4, PDF da semana e treino sem internet

**Entrou**
- Painel do PDF na página da semana publicada, com o download do arquivo.
- Sessões do aluno e fila de alertas de dor para o treinador.

**Testes:** 579 testes e 137 no navegador, na verificação completa do GitHub. Também passou o ciclo completo de ponta a ponta (HIST-ET-020), com API, banco, serviço de PDF, web e aplicativo reais.

**Sem teste ou com limite conhecido**
- Leitor de tela.
- A imagem Docker não foi construída.

**Como voltar:** Coloque a imagem da v0.4.0. Não há banco neste repositório.

## v0.4.0 | 17/12/2026 | Sprint 3, semana do aluno, IA, revisão e aprovação

**Entrou**
- Nova semana, espera da IA, revisão e aprovação numa só página da semana.
- Editores em tela cheia, aviso antes de sair com texto não salvo e escolha quando a IA termina com texto pendente.
- Ao sair da conta, a tela pergunta antes e apaga os rascunhos guardados no navegador.

**Testes:** 539 testes e 124 no navegador, na verificação completa do GitHub. Também passou o teste de ponta a ponta com API, banco, web e aplicativo no navegador, todos reais.

**Sem teste ou com limite conhecido**
- Leitor de tela.
- A imagem Docker não foi construída.

**Como voltar:** Coloque a imagem da v0.3.0. Não há banco neste repositório.

## v0.3.0 | 17/12/2026 | Sprint 2, método, ficha e autorizações

**Entrou**
- Catálogo de exercícios: busca, exercício da equipe, cópia, substitutos e vídeo.
- Ficha do aluno, marcas de 1RM e lesões. Sem a autorização do aluno, a tela não mostra lesão nem diz se ela existe.
- Estado das seis autorizações na página do aluno.

**Testes:** 398 testes e 83 no navegador, na verificação completa do GitHub. Também passou o teste de ponta a ponta com API, banco, web e aplicativo no navegador, todos reais.

**Sem teste ou com limite conhecido**
- Leitor de tela.
- A imagem Docker não foi construída.

**Como voltar:** Coloque a imagem da v0.2.0. Não há banco neste repositório.

## v0.2.0 | 17/12/2026 | Sprint 1, acesso e equipes

**Entrou**
- Login, termos, aparelhos conectados, convite e redefinição de senha. O código do link sai do endereço ao abrir.
- Equipe com nome e cor, usuários e convites.
- Lista de alunos, troca de treinador e consulta da auditoria.

**Testes:** 266 testes e 50 no navegador, na verificação completa do GitHub. Também passou o teste de ponta a ponta com API, banco, web e aplicativo no navegador, todos reais.

**Sem teste ou com limite conhecido**
- Leitor de tela.
- A imagem Docker não foi construída.

**Como voltar:** Coloque a imagem da v0.1.0. Não há banco neste repositório.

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
