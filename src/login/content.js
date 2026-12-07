// ════════════════════════════════════════════════════════════
//  Conteúdo centralizado da tela de login — textos naturais e
//  objetivos, sem promessas exageradas ou métricas inventadas.
// ════════════════════════════════════════════════════════════

export const INSTITUCIONAL = {
  selo: "Gestão gastronômica inteligente",
  headline: "Gestão que acompanha o ritmo da sua operação.",
  descricao: "Pedidos, salão, cozinha, caixa e indicadores conectados em uma experiência simples para a equipe e completa para a gestão.",
  beneficios: [
    { icon: "central", texto: "Operação centralizada" },
    { icon: "tempo", texto: "Visão em tempo real" },
    { icon: "dados", texto: "Gestão orientada por dados" },
  ],
  rodape: "Plataforma segura · acesso por usuário e permissão",
};

// Tipos de estabelecimento atendidos pelo Pedido Prime — reforça, na tela de
// login, para QUEM o sistema é feito (valoriza e cria pertencimento). Ícones
// leves (emoji) + paleta neutra; o acento fica só no ponto/realce.
export const ESTABELECIMENTOS = {
  titulo: "Feito para o seu negócio gastronômico",
  itens: [
    { icon: "🍔", nome: "Hamburgueria" },
    { icon: "🍕", nome: "Pizzaria" },
    { icon: "🍣", nome: "Japonês & Sushi" },
    { icon: "🍽️", nome: "Restaurante" },
    { icon: "🍧", nome: "Açaiteria" },
    { icon: "☕", nome: "Cafeteria" },
    { icon: "🍢", nome: "Espetaria" },
    { icon: "🍺", nome: "Bar & Boteco" },
  ],
};

export const FORM = {
  titulo: "Bem-vindo ao Pedido Prime",
  subtitulo: "Entre com suas credenciais para acessar seu ambiente de gestão.",
  fraseValorMobile: "Pedidos, cozinha, caixa e gestão conectados.",
  labelUsuario: "Usuário",
  placeholderUsuario: "seu usuário",
  labelSenha: "Senha",
  esqueciSenha: "Esqueci minha senha",
  avisoSenha: "Entre em contato com o administrador do sistema para redefinir sua senha.",
  botaoEntrar: "Entrar na plataforma",
  botaoEntrando: "Validando acesso…",
  manterConectado: "Manter conectado neste aparelho",
  botaoQr: "Entrar com QR Code",
  seguranca: "Conexão criptografada · Dados protegidos conforme a LGPD",
  segurancaCurta: "Conexão criptografada · LGPD",
  ajuda: "Precisa de ajuda?",
  falarSuporte: "Falar com o suporte",
  voltarSite: "← Voltar ao site",
  offline: "Sistema offline — não foi possível conectar ao servidor. Acione o suporte.",
};

export const VALIDACAO = {
  usuarioVazio: "Informe seu usuário.",
  // Login por usuário (migration 298): o e-mail não entra mais.
  usuarioEhEmail: "O acesso agora é pelo usuário, não pelo e-mail. Ex.: Administrador ou caixa.loja",
  senhaVazia: "Digite sua senha.",
};

// Saudação conforme o horário e documento mascarado do cartão da empresa
// (tela de login, Layout A).
export function saudacaoDoHorario(data = new Date()) {
  const h = data.getHours();
  if (h >= 5 && h < 12) return "Bom dia";
  if (h >= 12 && h < 18) return "Boa tarde";
  return "Boa noite";
}

// "11222333000181" → "CNPJ ••.•••.•••/0001-81"; CPF mostra só o fim.
export function documentoMascaradoCurto(doc) {
  const d = String(doc || "").replace(/[^0-9A-Za-z]/g, "").toUpperCase();
  if (d.length === 14) return `CNPJ ••.•••.•••/${d.slice(8, 12)}-${d.slice(12)}`;
  if (d.length === 11) return `CPF •••.•••.•••-${d.slice(9)}`;
  return "";
}
