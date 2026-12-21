// Melhorias do módulo Cadastros e Cardápio. Mesmo formato de caixa-pdv.js (ver o comentário lá).

export const MELHORIAS_CADASTROS = [
  {
    id: "entregadores-acompanhamento",
    titulo: "Tela Entregadores: em rota, desempenho e confirmação da entrega",
    data: "2026-12-08",
    status: "publicado",
    liberadoEm: "2026-12-08 08:48",
    versao: "ab09c7dc",
    pedido: "Acompanhar quem está na rua e como cada entregador está indo, e confirmar a entrega com o código, tudo na tela de Entregadores.",
    implementado: [
      "Gestão › Entregadores: \"Em rota agora\" agrupa por entregador os pedidos despachados e ainda não confirmados (últimas 24 horas). Entrega na rua há 45 minutos ou mais fica destacada em laranja.",
      "Desempenho por entregador no período escolhido, com comparativo do período anterior: entregas, confirmadas, tempo do pedido até a saída, rota média, total médio e valor. Abre os produtos e a lista de entregas de cada um e exporta CSV.",
      "Confirmação da entrega com o código: o entregador ligado ao usuário logado vê as entregas dele e digita o código (até 5 tentativas). Para os demais usuários a tela mostra o passo a passo.",
      "Cadastro de entregadores mantido na mesma tela.",
      "Menu mais enxuto: \"Operação Mobile\" e \"Acessos Operacionais\" saíram do menu, mas o app do celular (/operacional) e os links antigos continuam funcionando.",
    ],
    prints: [],
    fonte: "docs/dev/entregadores-e-canais.md",
  },
];
