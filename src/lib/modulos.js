// ════════════════════════════════════════════════════════════
//  Módulos e telas por estabelecimento.
//  Um MÓDULO agrupa TELAS. O plano padrão diz o que já vem; por empresa o
//  administrador geral inclui, remove, demonstra (30 dias) ou contrata um
//  módulo inteiro ou uma tela só. Precedência: tela > módulo > plano.
//  Demonstração vencida é ignorada (volta a valer o que está abaixo dela).
//  O banco repete esta regra e este catálogo (migration 326; o teste confere).
// ════════════════════════════════════════════════════════════

import { hojeISO } from "./periodos.js";

export const DIAS_DEMO = 30;

const tela = (id, nome) => ({ id, nome });

export const MODULOS_CATALOGO = [
  { id: "visao", nome: "Visão geral", descricao: "Indicadores, resultados e copiloto de IA.",
    telas: [tela("dashboard", "Dashboard"), tela("relatorios", "Resultados"), tela("copiloto", "Copiloto IA")] },
  { id: "whatsapp", nome: "WhatsApp", descricao: "Atendimento e relacionamento pelo WhatsApp.",
    telas: [tela("whatsapp", "Atendimento"), tela("whatsapp-crm", "Clientes, desempenho e oportunidades do WhatsApp"), tela("whatsapp-config", "Configurações do WhatsApp")] },
  { id: "salao", nome: "Salão e atendimento", descricao: "Mesas, comandas, tablet e chamados.",
    telas: [tela("mesas", "Mesas"), tela("comandas-gestao", "Comandas"), tela("comandas", "QR Code"), tela("tablet", "Pedido no Tablet"), tela("chamados", "Chamados de Mesa")] },
  { id: "cozinha", nome: "Cozinha e impressão", descricao: "Tela da cozinha, painel de pedidos e impressoras.",
    telas: [tela("kitchen", "Cozinha"), tela("panel", "Painel de Pedidos"), tela("setores", "Setores de Produtos"), tela("setor-impressoras", "Setor Impressoras"), tela("impressoes", "Impressões Setores")] },
  { id: "vendas", nome: "Vendas e caixa", descricao: "Venda no PDV, fechamento e formas de pagamento.",
    telas: [tela("cashier", "Venda PDV"), tela("caixa", "Fechamento de Caixa"), tela("pagamento", "Formas de Pagamento"), tela("fiscal-caixa", "Fiscal de Caixa")] },
  { id: "cardapio", nome: "Cardápio", descricao: "Produtos, categorias e destaques.",
    telas: [tela("products", "Produtos"), tela("categorias", "Categorias"), tela("destaque", "Produtos em Destaque")] },
  { id: "delivery", nome: "Delivery", descricao: "Cardápio externo, entregadores e iFood.",
    telas: [tela("cardapioext", "Cardápio Externo"), tela("entregadores", "Entregadores"), tela("ifood", "iFood")] },
  { id: "clientes", nome: "Clientes e promoções", descricao: "CRM, fidelidade, promoções e cupons.",
    telas: [tela("crm", "Clientes / CRM"), tela("fidelidade", "Fidelidade"), tela("promocoes", "Promoções"), tela("cupons", "Cupons")] },
  { id: "financeiro", nome: "Financeiro", descricao: "Lançamentos, contas e convênio.",
    telas: [tela("financeiro", "Visão Financeira"), tela("lancamentos", "Lançamentos"), tela("contas-receber", "Contas a Receber"), tela("contas-pagar", "Contas a Pagar"), tela("convenio", "Convênio")] },
  { id: "fiscal", nome: "Fiscal", descricao: "NF-e, NFC-e e tributação.",
    telas: [
      tela("painel-fiscal", "Painel Fiscal"), tela("monitor-sefaz", "Monitor SEFAZ"), tela("atualizacoes-fiscais", "Atualizações fiscais"), tela("notas-fiscais", "Notas Emitidas"), tela("vendas-sem-nota", "Venda Balcão"),
      tela("cancelamento-nfce", "Cancelar NFC-e"), tela("cancelamento-nfe", "Cancelar NF-e"), tela("xmls-fiscais", "XMLs fiscais"),
      tela("dados-fiscais-empresa", "Dados da Empresa"), tela("emissao-fiscal", "Emissão"), tela("config-fiscal", "Tributação"),
      tela("tributos-ibpt", "Tributos (IBPT)"), tela("testes-fiscais", "Testes (homologação)"), tela("fiscal", "Cadastros Fiscais"),
      tela("como-funciona-fiscal", "Como funciona"),
    ] },
  { id: "administracao", nome: "Usuários e administração", descricao: "Usuários, permissões e auditoria.", avulso: false,
    telas: [tela("users", "Usuários"), tela("cargos", "Cargos / Perfis"), tela("access", "Permissões"), tela("link", "Usuário x Acesso"), tela("auditoria", "Auditoria"), tela("versoes", "Controle de Versões")] },
];

export const moduloPorId = (id) => MODULOS_CATALOGO.find((m) => m.id === id) || null;
export const moduloDaTela = (telaId) => MODULOS_CATALOGO.find((m) => m.telas.some((t) => t.id === telaId)) || null;
export const nomeDaTela = (telaId) => moduloDaTela(telaId)?.telas.find((t) => t.id === telaId)?.nome || telaId;
export const nomeDoAlvo = (tipo, alvo) => (tipo === "modulo" ? moduloPorId(alvo)?.nome || alvo : nomeDaTela(alvo));

export function demoVencida(lib, hoje = hojeISO()) {
  return lib?.modo === "demo" && (!lib.demoFim || lib.demoFim < hoje);
}

export function ajusteDe(liberacoes, tipo, alvo) {
  return (liberacoes || []).find((l) => l.alvoTipo === tipo && l.alvo === alvo) || null;
}

// Ajuste que vale para a tela agora (o dela; senão o do módulo). Demonstração vencida não conta.
export function ajusteVigente(telaId, liberacoes, hoje = hojeISO()) {
  if (!liberacoes?.length) return null;
  const daTela = ajusteDe(liberacoes, "tela", telaId);
  if (daTela && !demoVencida(daTela, hoje)) return daTela;
  const modulo = moduloDaTela(telaId);
  const doModulo = modulo ? ajusteDe(liberacoes, "modulo", modulo.id) : null;
  return doModulo && !demoVencida(doModulo, hoje) ? doModulo : null;
}

// A empresa já teve algum ajuste (vigente ou não) que alcança a tela?
export function temAjuste(telaId, liberacoes) {
  const modulo = moduloDaTela(telaId);
  return !!(ajusteDe(liberacoes, "tela", telaId) || (modulo && ajusteDe(liberacoes, "modulo", modulo.id)));
}

// Situação do módulo na empresa. `liberada(telaId)` e `noPlano(telaId)` vêm de plans.js.
export function situacaoModulo(modulo, liberacoes, { liberada, noPlano }, hoje = hojeISO()) {
  const telas = modulo.telas.map((t) => {
    const ativo = liberada(t.id);
    return { ...t, liberada: ativo, noPlano: noPlano(t.id), ajuste: ajusteVigente(t.id, liberacoes, hoje), proprio: ajusteDe(liberacoes, "tela", t.id) };
  });
  const liberadas = telas.filter((t) => t.liberada).length;
  const ajuste = ajusteDe(liberacoes, "modulo", modulo.id);
  const demos = [ajuste, ...telas.map((t) => t.proprio)].filter((l) => l?.modo === "demo");
  const demoAtiva = demos.filter((l) => !demoVencida(l, hoje)).map((l) => l.demoFim).sort()[0] || null;
  const demoEncerrada = !demoAtiva ? demos.filter((l) => demoVencida(l, hoje)).map((l) => l.demoFim).sort().pop() || null : null;
  // Grupo em que o cartão aparece na tela.
  const grupo = demoAtiva ? "demo" : liberadas === 0 ? "avulso" : "ativo";
  return { modulo, telas, liberadas, total: telas.length, ajuste, demoAtiva, demoEncerrada, grupo };
}
