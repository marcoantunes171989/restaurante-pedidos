// Melhorias do módulo Financeiro. Mesmo formato de caixa-pdv.js (ver o comentário lá).

export const MELHORIAS_FINANCEIRO = [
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
