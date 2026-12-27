// Conteúdo do topo da página (Hero) e capturas reais das telas.
import { moldeTela } from "./moldes";

// Foto de fundo do topo: imagem de ambiente, mantida a pedido do responsável.
const FOTO_DE_FUNDO = "/img/landing/hero-mockup-operacao.webp";

// Benefícios verificáveis, sem métricas comerciais inventadas.
const DESTAQUES_DO_TOPO = [
  {
    valor: "Tempo real",
    label: "pedidos e produção conectados",
    icon: "barChart",
  },
  {
    valor: "Visão única",
    label: "vendas, caixa e gestão",
    icon: "wallet",
  },
];

// Só o que o código comprova: app web em nuvem, telas responsivas,
// atualização em tempo real (Supabase Realtime) e permissões por função.
const SELOS_DO_TOPO = [
  {
    label: "100% em nuvem",
    icon: "cloud",
  },
  { label: "Celular, tablet e computador", icon: "globe" },
  { label: "Módulo de NFC-e e NF-e", icon: "receipt" },
  {
    label: "Atendimento pelo WhatsApp",
    icon: "messageCircle",
  },
];

const CONTEUDO_DO_TOPO = {
  // O título de benefício tem como prova visual a gestão em tempo real.
  destaqueLaranja:
    "GESTÃO EM",
  destaqueBranco:
    "TEMPO REAL",
  subtitulo: "Vendas, operação e desempenho em uma visão clara.",
  apoio: "Cardápio digital, pedidos, produção, caixa e gestão na mesma plataforma, feita para a rotina de restaurantes.",
  ctaPrimario:
    "Conhecer soluções",
  ctaSecundario:
    "Ver demonstração",
  kpis: DESTAQUES_DO_TOPO,
  indicadores: SELOS_DO_TOPO,
  bg: FOTO_DE_FUNDO,
};

export const HERO = CONTEUDO_DO_TOPO;

// Capturas reais das telas atuais do sistema, com dados fictícios de demonstração.
export const TELAS = {
  pdv: moldeTela("pdv-desktop.webp", "Tela real da Venda PDV do Pedido Prime com o mapa de mesas e a conta aberta"),
  dashboard: moldeTela(
    "dashboard-desktop.webp",
    "Tela real do Dashboard do Pedido Prime com faturamento, ticket médio e prioridades do dia",
  ),
  cozinha: moldeTela("cozinha-tablet.webp", "Tela real da Cozinha do Pedido Prime no tablet, com pedidos novos e em preparo"),
  central: moldeTela("central-celular.webp", "Tela real da Central Operacional do Pedido Prime no celular"),
  cardapioCelular: moldeTela("cardapio-celular.webp", "Tela real do cardápio digital do Pedido Prime no celular"),
  produtoCelular: moldeTela(
    "produto-celular.webp",
    "Tela real de produto no cardápio digital, com opção de remover ingredientes e observação",
  ),
  cardapioTablet: moldeTela(
    "cardapio-tablet.webp",
    "Tela real do cardápio digital do Pedido Prime no tablet, com itens no carrinho",
  ),
};
