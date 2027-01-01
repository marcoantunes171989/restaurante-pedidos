// Tabelas de rótulos e rotas usadas no registro de permanência por tela.
// Cada uma é uma lista de pares [chave, texto], para ficar fácil de revisar linha a linha.

/** Rótulos amigáveis das seções do painel administrativo. */
const LABELS_ADMIN = Object.fromEntries([
  ["dashboard", "Dashboard"],
  ["analise-gerencial", "Análise Gerencial"],
  ["controle-acessos", "Controle de Acessos"],
  ["products", "Produtos"],
  ["categorias", "Categorias"],
  ["users", "Usuários"],
  ["cargos", "Cargos / Perfis"],
  ["access", "Permissões"],
  ["link", "Usuário x Acesso"],
  ["auditoria", "Auditoria"],
  ["config", "Parâmetros"],
  ["plano", "Meu Plano"],
  ["minhaempresa", "Minha Empresa"],
  ["lojas", "Empresas"],
  ["licencas", "Licenças de Uso"],
  ["versoes", "Controle de Versões"],
  ["documentacao-melhorias", "Documentação de melhorias"],
  ["ambientes", "Ambientes & Releases"],
  ["manutencao", "Manutenção"],
  ["financeiro", "Visão Financeira"],
  ["lancamentos", "Lançamentos"],
  ["contas-receber", "Contas a Receber"],
  ["contas-pagar", "Contas a Pagar"],
  ["fornecedores", "Fornecedores"],
  ["convenio-empresas", "Empresas Convênio"],
  ["convenio", "Convênio"],
  ["auditoria-recebimentos", "Auditoria de recebimentos"],
  ["caixa", "Fechamento de Caixa"],
  ["caixa-historico", "Histórico de Caixas"],
  ["caixa-tesouraria", "Conferência da Tesouraria"],
  ["caixa-pdvs", "Cadastro de PDV"],
  ["caixa-operadores", "Cadastro de Operador"],
  ["pagamento", "Formas de Pagamento"],
  ["crm", "Clientes / CRM"],
  ["fidelidade", "Fidelidade"],
  ["promocoes", "Promoções"],
  ["cupons", "Cupons"],
  ["cardapioqr", "Cardápio QR"],
  ["cardapioext", "Cardápio Externo"],
  ["entregadores", "Entregadores"],
  ["ifood", "iFood"],
  ["whatsapp", "Atendimento WhatsApp"],
  ["whatsapp-crm", "Clientes do WhatsApp"],
  ["whatsapp-desempenho", "Desempenho do WhatsApp"],
  ["whatsapp-oportunidades", "Oportunidades do WhatsApp"],
  ["whatsapp-config", "Configurações do WhatsApp"],
  ["painel-fiscal", "Painel Fiscal"],
  ["monitor-sefaz", "Monitor SEFAZ"],
  ["atualizacoes-fiscais", "Atualizações fiscais"],
  ["notas-fiscais", "Notas Emitidas"],
  ["vendas-sem-nota", "Venda Balcão"],
  ["cancelamento-nfce", "Cancelar NFC-e"],
  ["cancelamento-nfe", "Cancelar NF-e"],
  ["xmls-fiscais", "XMLs fiscais"],
  ["dados-fiscais-empresa", "Dados da Empresa (Fiscal)"],
  ["fiscal", "Cadastros Fiscais"],
  ["emissao-fiscal", "Emissão Fiscal"],
  ["tributos-ibpt", "Tributos (IBPT)"],
  ["testes-fiscais", "Testes Fiscais"],
  ["como-funciona-fiscal", "Como funciona (Fiscal)"],
  ["config-fiscal", "Tributação"],
  ["central-fiscal", "Central Fiscal"],
  ["setores", "Setores de Produtos"],
  ["setor-impressoras", "Setor Impressoras"],
  ["impressoes", "Impressões Setores"],
  ["operacaomobile", "Operação Mobile"],
  ["acessosop", "Acessos Operacionais"],
]);

const LABELS_TAB = Object.fromEntries([
  ["tablet", "Tablet / Mesa"],
  ["kitchen", "Cozinha"],
  ["panel", "Painel"],
  ["cashier", "Venda PDV"],
  ["opmobile", "Operação Mobile"],
  ["admin", "Administração"],
]);

const LABELS_OP = Object.fromEntries([
  ["central", "Operacional · Central"],
  ["pedidos", "Operacional · Pedidos"],
  ["cozinha", "Operacional · Cozinha"],
  ["bar", "Operacional · Bar"],
  ["caixa", "Operacional · Caixa"],
]);

/** Telas de aba única: chave = aba, rota fixa. */
const ROTAS_TAB = Object.fromEntries([
  ["kitchen", "/admin/cozinha"],
  ["panel", "/app/painel"],
  ["cashier", "/app/caixa"],
  ["tablet", "/app/tablet"],
]);

/** Tela do painel administrativo: a rota espelha a seção. */
function telaAdmin(secaoAdmin) {
  return {
    screenKey: `admin.${secaoAdmin}`,
    screenLabel: LABELS_ADMIN[secaoAdmin] || `Admin · ${secaoAdmin}`,
    route: `/admin/${secaoAdmin}`,
  };
}

/** Tela do app operacional: a central fica na raiz, as demais em /operacional/<aba>. */
function telaOperacional(aba) {
  return {
    screenKey: `opmobile.${aba}`,
    screenLabel: LABELS_OP[aba] || `Operacional · ${aba}`,
    route: aba === "central" ? "/operacional" : `/operacional/${aba}`,
  };
}

// Chave, rota e rótulo da tela atual, para o registro de permanência.
// O parâmetro `estado` pode trazer { activeTab, adminSection, opmobileTab }.
export function resolverTelaAcesso(estado = {}) {
  const telaAtual = estado.activeTab || "login";
  if (telaAtual === "admin") return telaAdmin(estado.adminSection || "dashboard");
  if (telaAtual === "opmobile") return telaOperacional(estado.opmobileTab || "central");
  if (Object.hasOwn(ROTAS_TAB, telaAtual)) return { screenKey: telaAtual, screenLabel: LABELS_TAB[telaAtual], route: ROTAS_TAB[telaAtual] };
  return { screenKey: telaAtual, screenLabel: LABELS_TAB[telaAtual] || telaAtual, route: "/" };
}
