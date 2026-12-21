// Melhorias do módulo Gerencial. Mesmo formato de caixa-pdv.js (ver o comentário lá).

export const MELHORIAS_GERENCIAL = [
  {
    id: "relatorio-vendas-por-quilo",
    titulo: "Relatório Vendas por quilo",
    data: "2026-12-16",
    status: "publicado",
    liberadoEm: "2026-12-16 10:10",
    versao: "e3748287",
    pedido: "Para a loja de comida por quilo (com balança), ver quantos quilos e pratos foram vendidos, quanto faturaram e em que horários o movimento é maior.",
    implementado: [
      "Relatórios › Vendas por quilo, com filtro de período. Só aparece no menu, no atalho da Visão geral e no endereço direto para lojas que têm produto \"Vendido por peso\".",
      "Indicadores do período: quilos vendidos, pratos (cada item pesado conta 1), peso médio, faturamento dos pratos (sem taxa e sem bebidas) e preço médio por quilo.",
      "Quilos por dia, por horário (o horário de pico fica em laranja, pela hora da pesagem) e por produto.",
      "Considera só pedidos pagos, sem cancelados; o dia vem da data do pedido.",
    ],
    prints: [],
    fonte: "docs/dev/balanca-toledo.md",
  },
];
