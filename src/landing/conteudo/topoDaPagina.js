// Hero e capturas reais das telas.
import { moldeTela } from "./moldes";

export const HERO = {
  // Título de benefício: a prova visual é a gestão em tempo real.
  destaqueLaranja: "GESTÃO EM",
  destaqueBranco: "TEMPO REAL",
  subtitulo: "Vendas, operação e desempenho em uma visão clara.",
  apoio:
    "Cardápio digital, pedidos, produção, caixa e gestão na mesma plataforma, feita para a rotina de restaurantes.",
  ctaPrimario: "Conhecer soluções",
  ctaSecundario: "Ver demonstração",
  // Benefícios verificáveis, sem métricas comerciais inventadas.
  kpis: [
    { valor: "Tempo real", label: "pedidos e produção conectados", icon: "barChart" },
    { valor: "Visão única", label: "vendas, caixa e gestão", icon: "wallet" },
  ],
  // Só o que o código comprova: app web em nuvem, telas responsivas,
  // atualização em tempo real (Supabase Realtime) e permissões por função.
  indicadores: [
    { label: "100% em nuvem", icon: "cloud" },
    { label: "Celular, tablet e computador", icon: "globe" },
    { label: "NFC-e e NF-e na venda", icon: "receipt" },
    { label: "Atendimento pelo WhatsApp", icon: "messageCircle" },
  ],
  // Foto de fundo do topo (ambiente, mantida a pedido do responsável).
  bg: "/img/landing/hero-mockup-operacao.webp",
};

// Capturas reais das telas atuais do sistema, com dados fictícios de
// demonstração.
export const TELAS = {
  pdv: moldeTela(
    "pdv-desktop.webp",
    "Tela real da Venda PDV do Pedido Prime com o mapa de mesas e a conta aberta",
  ),
  dashboard: moldeTela(
    "dashboard-desktop.webp",
    "Tela real do Dashboard do Pedido Prime com faturamento, ticket médio e prioridades do dia",
  ),
  cozinha: moldeTela(
    "cozinha-tablet.webp",
    "Tela real da Cozinha do Pedido Prime no tablet, com pedidos novos e em preparo",
  ),
  central: moldeTela(
    "central-celular.webp",
    "Tela real da Central Operacional do Pedido Prime no celular",
  ),
  cardapioCelular: moldeTela(
    "cardapio-celular.webp",
    "Tela real do cardápio digital do Pedido Prime no celular",
  ),
  produtoCelular: moldeTela(
    "produto-celular.webp",
    "Tela real de produto no cardápio digital, com opção de remover ingredientes e observação",
  ),
  cardapioTablet: moldeTela(
    "cardapio-tablet.webp",
    "Tela real do cardápio digital do Pedido Prime no tablet, com itens no carrinho",
  ),
};
