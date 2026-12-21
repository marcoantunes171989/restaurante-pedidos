// Melhorias do módulo Financeiro. Mesmo formato de caixa-pdv.js (ver o comentário lá).

export const MELHORIAS_FINANCEIRO = [
  {
    id: "convenio-telas-novas",
    titulo: "Convênios redesenhado: empresas, títulos e relatório de fechamento",
    data: "2026-12-06",
    status: "publicado",
    liberadoEm: "2026-12-06 17:07",
    versao: "856444a2",
    pedido: "Refazer as telas de Convênios do Financeiro para ficarem iguais ao modelo aprovado, mais fáceis de usar e com o relatório de fechamento pronto para imprimir.",
    implementado: [
      "Quatro abas no topo: Empresas, Clientes vinculados, Títulos e fechamento e Relatório.",
      "Empresas: o cadastro deixou de ser uma janela. Agora há uma lista com busca e \"+ Nova empresa\" à esquerda e, à direita, o formulário completo com 4 cartões de resumo (usado no ciclo, disponível, a receber e vencido) e os botões Inativar convênio e Salvar empresa no rodapé.",
      "Títulos e fechamento e Relatório foram reescritos no modelo aprovado, com o relatório de fechamento impresso. As abas filtram só os lançamentos de convênio.",
      "Novo campo \"bloquear após dias vencido\" por empresa: é a carência real do bloqueio por inadimplência (antes bloqueava no primeiro dia após o vencimento). A opção de imprimir comprovante também passou a ser respeitada no caixa.",
      "A migration 282 (aditiva) guardou outros campos do formulário para a próxima etapa (CFOP, limite por cliente, desconto, forma de cobrança, extrato mensal e taxa de serviço). Eles ainda não mudam venda nem emissão.",
    ],
    prints: [],
    fonte: "supabase/migrations/282 e commit dbc8473a",
  },
  {
    id: "convenio-seguro-por-loja",
    titulo: "Convênio protegido por loja (auditoria de segurança)",
    data: "2026-12-15",
    status: "publicado",
    liberadoEm: "2026-12-16",
    pedido: "Garantir que boletos, fechamentos e dados do Convênio de uma empresa não possam ser vistos nem alterados por visitantes ou por outra loja.",
    implementado: [
      "Boleto e nota do convênio: só quem recebe pagamento ou é gestor daquela loja consegue gerar ou baixar (migration 352 e a emissão fiscal).",
      "Empresas e fechamentos do convênio: só com login e só da própria loja, inclusive ao gerar e mesclar fechamentos (migration 354).",
      "O hash do PIN do convênio deixou de ser devolvido na lista de clientes (migration 353).",
      "Baixa de fechamento do convênio só por quem recebe pagamento ou é gestor da loja (migration 341, aplicada em produção em 16/12/2026 e conferida por leitura).",
      "No mesmo pacote: usuário desativado perde o acesso (350), limite de tentativas de login (351) e assinatura do QZ Tray só para usuário logado.",
      "Ainda aberto, segundo o documento técnico: a leitura direta da tabela de clientes entrega a coluna do hash do PIN onde ela existe; a proposta é movê-la para uma tabela sem acesso pelo navegador.",
    ],
    prints: [],
    fonte: "docs/dev/SEGURANCA_API_BANCO.md",
  },
];
