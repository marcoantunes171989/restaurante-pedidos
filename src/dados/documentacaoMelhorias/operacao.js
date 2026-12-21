// Melhorias do módulo Salão e Cozinha. Mesmo formato de caixa-pdv.js (ver o comentário lá).

export const MELHORIAS_OPERACAO = [
  {
    id: "cozinha-kds",
    titulo: "Tela da Cozinha redesenhada (KDS)",
    data: "2026-12-01",
    status: "publicado",
    liberadoEm: "2026-12-01 15:52",
    versao: "e756bf05",
    pedido: "Deixar a tela da cozinha mais limpa e fácil de ler à distância, com uma ação clara por etapa do pedido, no celular, no tablet e na TV.",
    implementado: [
      "Cabeçalho em azul petróleo com relógio e contador de pedidos atrasados (em laranja).",
      "Cada card mostra só o essencial: mesa, retirada ou entrega, número curto do pedido (#N), comanda, selo de WhatsApp, cronômetro (laranja a partir de 20 minutos) e itens com a quantidade em destaque. \"Sem\", \"adicionar\" e observações aparecem numa faixa laranja clara.",
      "Uma ação principal por etapa: Iniciar preparo, Marcar pronto e Entregue. Cancelar virou um ✕ discreto no topo do card.",
      "No celular, o pedido fica em abas (Na fila, Preparando, Prontos); no tablet e na TV, em 3 colunas.",
      "A regra dos pedidos não mudou: status, trava de entrega com pagamento pendente (com lembrete ao cliente pelo WhatsApp), cancelamento, filtro por setor e atualização em tempo real. Não houve migration.",
    ],
    prints: [],
    fonte: "docs/dev/ (sem documento próprio; commit 0ce6872e)",
  },
  {
    id: "juntar-mesas",
    titulo: "Juntar mesas na conta aberta",
    data: "2026-12-12",
    status: "publicado",
    liberadoEm: "2026-12-12 22:29",
    versao: "967f0d43",
    pedido: "Quando clientes de mesas diferentes passam a pagar juntos, trazer as outras mesas ocupadas para uma só conta, em vez de o botão apenas avisar que não estava disponível.",
    implementado: [
      "No PDV, em conta de mesa, o botão \"Juntar mesas\" (e o atalho Ctrl+J) abre uma janela compacta com as outras mesas ocupadas. Você marca uma ou mais, vê quanto a conta passa a valer e confirma.",
      "A conta aberta na tela é a principal e continua aberta; cada pedido mantém o próprio cliente e a própria comanda (a janela avisa quando as comandas são diferentes).",
      "Segurança: não junta mesa que já recebeu pagamento parcial; a janela pede uma confirmação antes e registra a ação na auditoria (\"juntar_mesas\"). Não pede PIN de supervisor.",
      "Para devolver itens depois, use \"Separar itens\"; não existe um botão de desjuntar.",
      "Não precisou de migration: reaproveita a mesma gravação da transferência de mesa. Cobertura por testes automáticos; o documento técnico ainda lista a conferência no HML com duas mesas ocupadas de verdade.",
    ],
    prints: [],
    fonte: "docs/dev/juntar-mesas.md",
  },
];
