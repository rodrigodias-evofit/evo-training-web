# Versões

## v0.8.0 | 18/12/2026 | Decisões do dono: idade, aviso versão 2 e prazos de guarda

**Entrou**
- No convite de aluno, quem convida marca "Confirmo que este aluno tem 18 anos ou mais." Sem a marca, o convite não sai.
- O aviso de privacidade na versão 2: quem aceitou a versão 1 é levado a aceitar de novo.
- O rótulo da limpeza diária da auditoria e do registro de acesso, que agora seguem os prazos.
- Os agentes de código não leem os arquivos de segredo.

**Testes:** 854 testes rápidos passaram.

**Como voltar:** coloque a imagem da v0.7.1.

## v0.7.1 | 18/12/2026 | Correções da auditoria de segurança

**Entrou**
- O BFF tem tempo limite: 30 s, ou 120 s para arquivos. Ao estourar, ele responde 504 com mensagem clara e não segue redirecionamento da API.
- Em produção, o cookie de sessão se chama `__Host-evo_session`. A web não sobe em produção com `COOKIE_SECURE=false`.
- Cabeçalhos `Cross-Origin-Opener-Policy: same-origin` e `object-src 'none'`.
- As telas de turmas, alertas de dor e WOD conferem o papel no servidor. "Alertas de dor" aparece só para o treinador.
- O aviso de privacidade agora é público, em `/privacy/notice`, com link no login e no menu.
- Mensagens dos limites novos (convites e CSV da auditoria) e o rótulo da limpeza da auditoria.
- Scripts de instalação desligados, imagem fixada por digest e Dependabot com react e react-dom juntos.

**Testes:** 850 testes rápidos e a compilação passaram, e também os testes de navegador das telas tocadas.

**Como voltar:** coloque a imagem da v0.7.0.

## v0.7.0 | 18/12/2026 | Sprint 6, evolução e fechamento

**Entrou**
- Medidas e álbum do aluno para o treinador, com as autorizações (a) e (f) para medidas e (c) e (d) para o álbum.
- Tela de uso de IA para o administrador (`/team/ai`): limite, gasto, reservado, aviso em 80%. Mostra o gasto por tipo; o contrato não tem o gasto por dia.
- Botão "Baixar CSV" na auditoria, pelo `/bff`.
- As 33 telas cabem em 360 px e nenhum controle primário fica abaixo de 44 × 44.

**Testes:** 809 testes e 268 no navegador. Também passou o teste real do sprint 6, duas vezes seguidas, com API, banco, serviço de PDF, web e aplicativo reais: medidas com (a) e (f), álbum cifrado e sem EXIF, gordura desligada, exportação com senha, apagamento da conta com o banco e o disco conferidos, histórico de acessos, uso de IA e CSV da auditoria, e registros sem dado pessoal.

**Sem teste ou com limite conhecido**
- Leitor de tela.
- A imagem Docker não foi construída.

**Como voltar:** Coloque a imagem da v0.6.0. Não há banco neste repositório.

## v0.6.0 | 18/12/2026 | Sprint 5, turmas, WOD e refeições

**Entrou**
- Turmas e montagem do WOD, com publicação para a turma e o painel do PDF do WOD.
- Resultados do WOD por turma, com Rx separado de escalado.
- Refeições do aluno para o treinador com as autorizações (a) e (f). A foto abre pelo `/bff`; sem (f), a tela mostra o aviso.

**Testes:** 733 testes e 172 no navegador. Também passou o teste real do sprint 5, com API, banco, serviço de PDF, web e aplicativo reais: turma e WOD com PDF, resultado e quadro, refeição com foto cifrada e sem EXIF, acesso do treinador com e sem autorização e revogação.

**Sem teste ou com limite conhecido**
- Leitor de tela.
- A imagem Docker não foi construída.

**Como voltar:** Coloque a imagem da v0.5.0. Não há banco neste repositório.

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
