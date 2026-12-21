// Melhorias do módulo Cadastros e Cardápio. Mesmo formato de caixa-pdv.js (ver o comentário lá).

export const MELHORIAS_CADASTROS = [
  {
    id: "ifood-pedidos-pela-api",
    titulo: "iFood: pedidos pela API na mesma operação da loja",
    data: "2026-12-15",
    status: "homologacao",
    pedido: "Receber os pedidos do iFood direto no sistema, sem digitar, passando pela cozinha, pelo caixa e pela nota como qualquer outro pedido.",
    implementado: [
      "Os pedidos chegam pelo iFood a cada 30 segundos (ou por aviso assinado) e entram como novos. A loja tem 8 minutos para aceitar, com som e aviso nas outras telas; com \"aceitar automaticamente\" a confirmação é imediata.",
      "Ao aceitar, o pedido vira um pedido normal do sistema (origem iFood, selo iFood), com setor por produto e impressão na Cozinha. \"Preparando\" e \"pronto\" na cozinha são avisados ao iFood.",
      "No Caixa (PDV e celular) e na Central de Pedidos aparece o bloco \"iFood · Em andamento\" com aceitar, recusar, marcar pronto e despachar, sem cobrar duas vezes o que o iFood já recebeu.",
      "Fechamento no servidor com os valores do iFood (preço cobrado no iFood, taxa de entrega só se a entrega é da loja), com estoque, caixa e Venda Balcão. A NFC-e pode sair ao despachar, e a finalizadora \"iFood\" entra no fechamento do caixa.",
      "Configuração em 4 passos na tela iFood, com \"Testar conexão\". O ID da loja só vale depois de confirmado pelo administrador geral (migration 356).",
      "Situação: funcionando em homologação e escondido em produção. Faltam as chaves de desenvolvedor do iFood, a validação dos contratos da API com o primeiro pedido real ou de teste e o contador para o código da forma de pagamento na nota.",
    ],
    prints: [],
    fonte: "docs/dev/IFOOD.md",
  },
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
