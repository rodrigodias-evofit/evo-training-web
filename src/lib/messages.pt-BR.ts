const minutes = (s: number) => {
  const m = Math.max(1, Math.ceil(s / 60));
  return `${m} ${m === 1 ? 'minuto' : 'minutos'}`;
};

export const messages = {
  app: { name: 'Evo-Training' },
  login: {
    title: 'Entrar', email: 'E-mail', password: 'Senha', submit: 'Entrar', invalid: 'E-mail ou senha incorretos.',
    error: 'Não foi possível entrar. Tente de novo.',
    locked: (s: number) => `Tente de novo em ${minutes(s)}.`,
    revoked: 'Sua sessão foi encerrada. Entre de novo.',
    expired: 'Sua sessão expirou. Entre de novo.',
  },
  athletes: { title: 'Atletas' },
  nav: {
    main: 'Navegação principal', skip: 'Pular para o conteúdo', athletes: 'Atletas', security: 'Segurança',
    logout: 'Sair', signedInAs: 'Conta',
  },
  terms: {
    title: 'Termos e privacidade', intro: 'Leia os documentos abaixo. Você só continua depois de aceitar todos.',
    version: (v: number) => `Versão ${v}`, accept: 'Li e aceito', continue: 'Continuar', saving: 'Salvando…',
    kind: { terms: 'Termos de uso', privacy: 'Aviso de privacidade' },
    done: 'Você já aceitou os documentos vigentes.', goOn: 'Ir para o sistema',
    stale: 'Os documentos mudaram. Leia as novas versões e aceite de novo.',
    saveError: 'Não foi possível registrar o aceite. Tente de novo.',
  },
  security: {
    title: 'Aparelhos', intro: 'Aparelhos com sessão aberta na sua conta.', end: 'Encerrar', endAll: 'Encerrar todas as outras',
    endLabel: (name: string) => `Encerrar a sessão em ${name}`, thisDevice: 'Este aparelho', unnamed: 'Aparelho sem nome',
    empty: 'Nenhum outro aparelho com sessão aberta.', lastUse: 'Último uso',
    client: { web: 'Navegador', mobile: 'Aplicativo' },
    actionError: 'Não foi possível encerrar a sessão. Tente de novo.',
  },
  session: { revoked: 'Sua sessão foi encerrada.', revokedHelp: 'Entre de novo para continuar.', signIn: 'Entrar' },
  state: {
    loading: 'Carregando…', loadingSlow: 'Está demorando. Você pode tentar de novo.', retry: 'Tentar de novo',
    error: 'Não foi possível concluir. Tente de novo.', offline: 'Você está sem internet.',
    forbidden: 'Você não tem acesso a esta tela.', forbiddenHelp: 'Fale com o administrador da equipe.',
    consentNeeded: (what: string) => `Para continuar, ative a autorização: ${what}.`, consentGo: 'Ver autorização',
    empty: 'Nada por aqui ainda.',
  },
} as const;
