// Melhorias do módulo CRM / WhatsApp. Mesmo formato de caixa-pdv.js (ver o comentário lá).

export const MELHORIAS_CRM_WHATSAPP = [
  {
    id: "crm-funil-vendas",
    titulo: "Funil de vendas no CRM",
    data: "2026-12-14",
    status: "publicado",
    liberadoEm: "2026-12-14 17:34",
    versao: "1853bd97",
    pedido: "Acompanhar cada oportunidade de venda do primeiro contato até o fechamento, com tarefas, metas e relatório, dentro do CRM do WhatsApp.",
    implementado: [
      "WhatsApp › CRM › aba \"Funil de vendas\": quadro em que as oportunidades se arrastam entre etapas. Cada etapa tem cor, chance de ganho e alerta de parado; a oportunidade tem valor e previsão de venda, e é ganha ou perdida com motivo. Até 10 funis por loja, com modelos prontos.",
      "Atalho \"Criar oportunidade\" na ficha do contato.",
      "Rotina: tarefas por oportunidade (data e tipo) com aviso no cartão e o indicador \"Tarefas para hoje\"; histórico automático com anotações; tarefa criada sozinha ao entrar numa etapa (nada é enviado ao cliente).",
      "Gestão: relatório por período (criadas, ganhas, perdidas, conversão e tempo para ganhar, por motivo, origem e responsável) e meta do mês por funil, em valor e quantidade.",
      "Formulário público de contato (/contato/código): vem desligado, com limite de envios, campo-isca contra robôs e aceite obrigatório.",
      "Conferido logado no HML em 14/12/2026 e publicado em produção na mesma data.",
    ],
    prints: [],
    fonte: "docs/dev/crm-funil-vendas.md",
  },
];
