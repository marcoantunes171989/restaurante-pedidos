// ────────────────────────────────────────────────────────────
//  Textos da tela de login, reunidos num só lugar. Frases curtas, no
//  vocabulário de quem usa o sistema no balcão, no salão e na cozinha.
// ────────────────────────────────────────────────────────────

/** Rótulos, botões e avisos da tela de acesso. */
export const FORM = {
  marca: "Pedido Prime",
  tituloEmpresa: "Qual é a sua empresa?",
  subtituloEmpresa: "Digite o CNPJ. Se deixar lembrado, este aparelho não pede de novo.",
  lembrarEmpresa: "Lembrar neste aparelho",
  botaoContinuar: "Continuar",
  botaoBuscando: "Buscando empresa…",
  tituloAcesso: "Entrar",
  empresaSemNome: "Sua empresa",
  trocarEmpresa: "Trocar",
  labelUsuario: "Usuário",
  placeholderUsuario: "Seu usuário",
  labelSenha: "Senha",
  esqueciSenha: "Esqueci minha senha",
  avisoSenha: "Peça uma nova senha ao responsável pelo sistema na sua loja.",
  manterConectado: "Lembrar usuário e senha",
  botaoEntrar: "Entrar",
  botaoEntrando: "Entrando…",
  botaoQr: "Entrar com QR Code",
  ajuda: "Precisa de ajuda?",
  falarSuporte: "Falar com o suporte",
  voltarSite: "Voltar ao site",
  offline: "Sem conexão com o servidor. Confira a internet ou fale com o suporte.",
};

const MSG_USUARIO_VAZIO = "Informe seu usuário.";
const MSG_USUARIO_EMAIL = "O acesso é pelo usuário, não pelo e-mail. Ex.: Administrador ou caixa.loja";
const MSG_SENHA_VAZIA = "Digite sua senha.";

/** Mensagens de validação dos campos (o acesso é por usuário, migration 298). */
export const VALIDACAO = {
  usuarioVazio: MSG_USUARIO_VAZIO,
  usuarioEhEmail: MSG_USUARIO_EMAIL,
  senhaVazia: MSG_SENHA_VAZIA,
  cnpjIncompleto: "Digite o CNPJ completo, com 14 caracteres.",
  cnpjInvalido: "CNPJ inválido. Confira os números.",
};
