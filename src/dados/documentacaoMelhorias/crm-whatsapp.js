// Melhorias do módulo CRM / WhatsApp. Mesmo formato de caixa-pdv.js (ver o comentário lá).

export const MELHORIAS_CRM_WHATSAPP = [
  {
    id: "agente-vendas-whatsapp",
    titulo: "Agente de vendas pelo WhatsApp",
    data: "2026-12-15",
    status: "homologacao",
    pedido: "Atender sozinho, pelo WhatsApp, quem quer conhecer o Pedido Prime: conversar, entender o estabelecimento e marcar uma apresentação, passando para a equipe quando necessário.",
    implementado: [
      "Conversa guiada por regras: apresentação, estabelecimento, cidade, segmento, mesas, pedidos por link, como controla hoje e três horários para escolher. Pula o que já se sabe, inclusive o que o cliente conta sem ser perguntado.",
      "Depois de marcado, envia lembrete na véspera e 1 hora antes. Entende remarcar, cancelar, outro horário, pedir pessoa e PARAR. Retoma quem parou de responder, até 2 vezes, de segunda a sábado, das 9h às 19h.",
      "Decisão de desenho: o agente nunca inventa preço, função ou horário e funciona sem chave de IA. A IA só responde dúvidas, e só com o texto \"Sobre o produto\" escrito no painel. Sem resposta ou sem horário que sirva, passa para a equipe e fica calado naquela conversa.",
      "Entram no agente quem escreve primeiro, quem envia o formulário do site com aceite, quem a equipe cadastra declarando a autorização e os contatos sincronizados da captação.",
      "Tela WhatsApp › Agente de vendas (só administrador geral, hoje só em homologação), com simulador das regras.",
      "Situação em 15/12/2026: testado em homologação pelo WhatsApp até marcar e cancelar. Produção não recebeu. Faltam a conta no Resend e o domínio de e-mail, o texto \"Sobre o produto\", o chip próprio de vendas e a publicação pela tela Atualizar Produção.",
    ],
    prints: [],
    fonte: "docs/dev/agente-vendas.md",
  },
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
