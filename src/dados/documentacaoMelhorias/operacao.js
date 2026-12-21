// Melhorias do módulo Salão e Cozinha. Mesmo formato de caixa-pdv.js (ver o comentário lá).

export const MELHORIAS_OPERACAO = [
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
