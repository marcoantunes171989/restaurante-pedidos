// Módulos da "Documentação de melhorias". Seguem os grupos do menu lateral do admin
// (src/app/menuDoAdmin.jsx): cada melhoria registrada fica em UM módulo, no arquivo de mesmo id.
// Para criar um módulo novo: acrescente a linha aqui e um arquivo <id>.js com a lista de melhorias.

export const MODULOS_DOCUMENTACAO = Object.freeze([
  { id: "caixa-pdv", nome: "Caixa / PDV", descricao: "Venda no PDV, abertura e fechamento de caixa, supervisor e cupons." },
  { id: "gerencial", nome: "Gerencial", descricao: "Dashboard, relatórios e copiloto de IA." },
  { id: "operacao", nome: "Salão e Cozinha", descricao: "Mesas, comandas, cozinha e impressões por setor." },
  { id: "cadastros", nome: "Cadastros e Cardápio", descricao: "Produtos, categorias, promoções, cupons, cardápio externo e entregadores." },
  { id: "crm-whatsapp", nome: "CRM / WhatsApp", descricao: "Atendimento, funil de clientes e campanhas pelo WhatsApp." },
  { id: "fiscal", nome: "Fiscal", descricao: "NFC-e, NF-e, tributação e monitor da SEFAZ." },
  { id: "financeiro", nome: "Financeiro", descricao: "Lançamentos, contas a pagar e a receber e convênio." },
  { id: "configuracoes", nome: "Configurações", descricao: "Parâmetros da empresa, usuários, permissões e plano." },
]);

// Situação de cada melhoria (ordem de "mais adiantada" para "menos").
export const STATUS_MELHORIA = Object.freeze({
  publicado: { rotulo: "Em produção", tom: "ok" },
  homologacao: { rotulo: "Em homologação", tom: "hml" },
  andamento: { rotulo: "Em andamento", tom: "andamento" },
  pendente: { rotulo: "Pendente", tom: "neutro" },
});
