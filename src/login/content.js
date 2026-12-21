// ────────────────────────────────────────────────────────────
//  Textos da tela de login, reunidos num só lugar. Linguagem direta,
//  sem promessa exagerada e sem número inventado.
// ────────────────────────────────────────────────────────────

const SELO = "Gestão gastronômica inteligente";
const HEADLINE = "Gestão que acompanha o ritmo da sua operação.";
const DESCRICAO =
  "Pedidos, salão, cozinha, caixa e indicadores conectados em uma experiência simples para a equipe e completa para a gestão.";
const RODAPE_INSTITUCIONAL = "Plataforma segura · acesso por usuário e permissão";
const BENEFICIOS = [
  ["central", "Operação centralizada"],
  ["tempo", "Visão em tempo real"],
  ["dados", "Gestão orientada por dados"],
];

/** Textos institucionais exibidos no painel de marca. */
export const INSTITUCIONAL = {
  selo: SELO,
  headline: HEADLINE,
  descricao: DESCRICAO,
  beneficios: BENEFICIOS.map(([icon, texto]) => ({ icon, texto })),
  rodape: RODAPE_INSTITUCIONAL,
};

// Tipos de negócio atendidos: mostra, no login, para quem o sistema foi feito.
// Emoji como ícone; a cor de destaque fica só no ponto/realce.
const NEGOCIOS_ATENDIDOS = [
  ["🍔", "Hamburgueria"],
  ["🍕", "Pizzaria"],
  ["🍣", "Japonês & Sushi"],
  ["🍽️", "Restaurante"],
  ["🍧", "Açaiteria"],
  ["☕", "Cafeteria"],
  ["🍢", "Espetaria"],
  ["🍺", "Bar & Boteco"],
];

export const ESTABELECIMENTOS = {
  titulo: "Feito para o seu negócio gastronômico",
  itens: NEGOCIOS_ATENDIDOS.map(([icon, nome]) => ({ icon, nome })),
};

// Pares [chave, texto] do formulário; a ordem das chaves é a do objeto exportado.
const PARES_FORM = [
  ["titulo", "Bem-vindo ao Pedido Prime"],
  ["subtitulo", "Entre com suas credenciais para acessar seu ambiente de gestão."],
  ["fraseValorMobile", "Pedidos, cozinha, caixa e gestão conectados."],
  ["labelUsuario", "Usuário"],
  ["placeholderUsuario", "seu usuário"],
  ["labelSenha", "Senha"],
  ["esqueciSenha", "Esqueci minha senha"],
  ["avisoSenha", "Entre em contato com o administrador do sistema para redefinir sua senha."],
  ["botaoEntrar", "Entrar na plataforma"],
  ["botaoEntrando", "Validando acesso…"],
  ["manterConectado", "Manter conectado neste aparelho"],
  ["botaoQr", "Entrar com QR Code"],
  ["seguranca", "Conexão criptografada · Dados protegidos conforme a LGPD"],
  ["segurancaCurta", "Conexão criptografada · LGPD"],
  ["ajuda", "Precisa de ajuda?"],
  ["falarSuporte", "Falar com o suporte"],
  ["voltarSite", "← Voltar ao site"],
  ["offline", "Sistema offline — não foi possível conectar ao servidor. Acione o suporte."],
];

/** Rótulos, botões e avisos do formulário de acesso. */
export const FORM = Object.fromEntries(PARES_FORM);

const MSG_USUARIO_VAZIO = "Informe seu usuário.";
const MSG_USUARIO_EMAIL = "O acesso agora é pelo usuário, não pelo e-mail. Ex.: Administrador ou caixa.loja";
const MSG_SENHA_VAZIA = "Digite sua senha.";

/** Mensagens de validação dos campos (o acesso é por usuário, migration 298). */
export const VALIDACAO = {
  usuarioVazio: MSG_USUARIO_VAZIO,
  usuarioEhEmail: MSG_USUARIO_EMAIL,
  senhaVazia: MSG_SENHA_VAZIA,
};

// Faixas de horário da saudação (hora cheia, início inclusivo e fim exclusivo).
const MANHA_ATE = 12;
const TARDE_ATE = 18;
const MANHA_DESDE = 5;

/** Saudação conforme o horário (cartão da empresa no login). */
export function saudacaoDoHorario(data = new Date()) {
  const hora = data.getHours();
  if (hora >= MANHA_DESDE && hora < MANHA_ATE) return "Bom dia";
  if (hora >= MANHA_ATE && hora < TARDE_ATE) return "Boa tarde";
  return "Boa noite";
}

/** Documento reduzido para o cartão: CNPJ mostra a filial e o dígito; CPF só o fim. */
export function documentoMascaradoCurto(doc) {
  const limpo = String(doc || "").replace(/[^0-9A-Za-z]/g, "").toUpperCase();
  if (limpo.length === 14) return `CNPJ ••.•••.•••/${limpo.slice(8, 12)}-${limpo.slice(12)}`;
  if (limpo.length === 11) return `CPF •••.•••.•••-${limpo.slice(9)}`;
  return "";
}
