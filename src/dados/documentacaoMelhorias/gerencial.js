// Melhorias do módulo Gerencial. Mesmo formato de caixa-pdv.js (ver o comentário lá).

export const MELHORIAS_GERENCIAL = [
  {
    id: "historico-quem-pagou",
    titulo: "Histórico de vendas mostra quem pagou",
    data: "2026-12-14",
    status: "publicado",
    liberadoEm: "2026-12-14 17:34",
    versao: "1853bd97",
    pedido: "Em conta dividida ou com pagamento parcial, saber no histórico de vendas quem pagou cada parte, com que forma e o que foi consumido.",
    implementado: [
      "No detalhe da venda (Relatórios → Histórico de vendas), a lista de pagamentos traz a forma, o valor, o nome de quem pagou e os produtos de cada pagamento.",
      "A exportação em CSV do histórico passou a incluir a coluna de quem pagou.",
      "Só lê os dados: não altera vendas nem o fechamento da conta. Duas migrations (328 e 329) trocam as consultas do detalhe e do histórico, e já estão aplicadas na produção.",
    ],
    prints: [],
    fonte: "docs/dev/cupons-80mm.md",
  },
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
