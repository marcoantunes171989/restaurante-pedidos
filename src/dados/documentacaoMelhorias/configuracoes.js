// Melhorias do módulo Configurações. Mesmo formato de caixa-pdv.js (ver o comentário lá).

export const MELHORIAS_CONFIGURACOES = [
  {
    id: "meu-plano-modulos",
    titulo: "Meu Plano: módulos e telas liberados por empresa",
    data: "2026-12-14",
    status: "publicado",
    pedido: "Poder liberar, remover ou dar uma demonstração de um módulo ou de uma tela só para cada empresa, sem depender de trocar o plano inteiro.",
    implementado: [
      "Catálogo de módulos e telas. Cada empresa pode receber ajustes por módulo inteiro ou por tela; a tela vale mais que o módulo, e o módulo vale mais que o plano. Sem ajuste, o acesso é exatamente o de antes.",
      "Ações do administrador geral em Meu Plano › Gerenciar: ativar como adicional, incluir sem cobrança, demonstração de 30 dias (só para o que está fora do plano), remover e voltar ao padrão.",
      "Demonstração vencida deixa de valer pela data, sem rotina agendada e sem apagar nenhum registro.",
      "Histórico de cada mudança, visível só ao administrador geral.",
      "Bloqueio também no servidor: gravações em telas removidas ou com demonstração vencida são recusadas pelo banco, não só escondidas na tela. Telas só de consulta (Dashboard, Relatórios, Cozinha, Painel, Tablet e CRM) são bloqueadas apenas na tela.",
      "Conferido logado no HML em 14/12/2026; as estruturas já existem no banco de produção.",
    ],
    prints: [],
    fonte: "docs/dev/meu-plano-modulos.md",
  },
];
