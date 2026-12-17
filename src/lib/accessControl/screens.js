/** Rótulos amigáveis das telas do painel para permanência de acesso. */
const LABELS_ADMIN = {
  dashboard: "Dashboard",
  "controle-acessos": "Controle de Acessos",
  products: "Produtos",
  categorias: "Categorias",
  users: "Usuários",
  cargos: "Cargos / Perfis",
  access: "Permissões",
  link: "Usuário x Acesso",
  auditoria: "Auditoria",
  config: "Configurações",
  plano: "Meu Plano",
  minhaempresa: "Minha Empresa",
  lojas: "Empresas",
  licencas: "Licenças de Uso",
  versoes: "Controle de Versões",
  ambientes: "Ambientes & Releases",
  manutencao: "Manutenção",
  financeiro: "Visão Financeira",
  lancamentos: "Lançamentos",
  "contas-receber": "Contas a Receber",
  "contas-pagar": "Contas a Pagar",
  caixa: "Fechamento de Caixa",
  pagamento: "Formas de Pagamento",
  crm: "Clientes / CRM",
  fidelidade: "Fidelidade",
  promocoes: "Promoções",
  cupons: "Cupons",
  cardapioqr: "Cardápio QR",
  cardapioext: "Cardápio Externo",
  entregadores: "Entregadores",
  ifood: "iFood",
  whatsapp: "Atendimento WhatsApp",
  "whatsapp-crm": "CRM do WhatsApp",
  "whatsapp-config": "Configurações do WhatsApp",
  "painel-fiscal": "Painel Fiscal",
  "monitor-sefaz": "Monitor SEFAZ",
  "notas-fiscais": "Notas Emitidas",
  "vendas-sem-nota": "Venda Balcão",
  "cancelamento-nfce": "Cancelar NFC-e",
  "cancelamento-nfe": "Cancelar NF-e",
  "xmls-fiscais": "XMLs fiscais",
  "dados-fiscais-empresa": "Dados da Empresa (Fiscal)",
  fiscal: "Cadastros Fiscais",
  "emissao-fiscal": "Emissão Fiscal",
  "tributos-ibpt": "Tributos (IBPT)",
  "testes-fiscais": "Testes Fiscais",
  "como-funciona-fiscal": "Como funciona (Fiscal)",
  "config-fiscal": "Tributação",
  "central-fiscal": "Central Fiscal",
  setores: "Setores de Produtos",
  "setor-impressoras": "Setor Impressoras",
  impressoes: "Impressões Setores",
  operacaomobile: "Operação Mobile",
  acessosop: "Acessos Operacionais",
};

const LABELS_TAB = {
  tablet: "Tablet / Mesa",
  kitchen: "Cozinha",
  panel: "Painel",
  cashier: "Venda PDV",
  opmobile: "Operação Mobile",
  admin: "Administração",
};

const LABELS_OP = {
  central: "Operacional · Central",
  pedidos: "Operacional · Pedidos",
  cozinha: "Operacional · Cozinha",
  bar: "Operacional · Bar",
  caixa: "Operacional · Caixa",
};

/** Telas de aba única: chave = aba, rota fixa. */
const ROTAS_TAB = {
  kitchen: "/admin/cozinha",
  panel: "/app/painel",
  cashier: "/app/caixa",
  tablet: "/app/tablet",
};

/**
 * Resolve chave/rota/rótulo da tela atual para tracking de permanência.
 * @param {{ activeTab?: string, adminSection?: string, opmobileTab?: string }} estado
 */
export function resolverTelaAcesso(estado = {}) {
  const tab = estado.activeTab || "login";

  if (tab === "admin") {
    const secao = estado.adminSection || "dashboard";
    return {
      screenKey: `admin.${secao}`,
      screenLabel: LABELS_ADMIN[secao] || `Admin · ${secao}`,
      route: `/admin/${secao}`,
    };
  }
  if (Object.hasOwn(ROTAS_TAB, tab)) {
    return { screenKey: tab, screenLabel: LABELS_TAB[tab], route: ROTAS_TAB[tab] };
  }
  if (tab === "opmobile") {
    const op = estado.opmobileTab || "central";
    return {
      screenKey: `opmobile.${op}`,
      screenLabel: LABELS_OP[op] || `Operacional · ${op}`,
      route: op === "central" ? "/operacional" : `/operacional/${op}`,
    };
  }
  return { screenKey: tab, screenLabel: LABELS_TAB[tab] || tab, route: "/" };
}
