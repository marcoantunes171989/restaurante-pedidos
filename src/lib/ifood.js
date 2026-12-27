// Integração iFood no navegador: chamada da API e regras puras da tela.
import { funcaoAusente } from "./parametrosCaixa.js";

export const COLUNAS = [
  { id: "novos", titulo: "Novos", status: ["novo"], vazio: "Nenhum pedido aguardando aceite." },
  { id: "preparo", titulo: "Na cozinha", status: ["aceito", "preparando"], vazio: "Nada em preparo." },
  { id: "prontos", titulo: "Prontos", status: ["pronto"], vazio: "Nenhum pedido pronto." },
  { id: "finalizados", titulo: "Finalizados", status: ["despachado", "concluido", "cancelado"], vazio: "Nada finalizado nas últimas 24 h." },
];

export const brl = (v) => Number(v || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
export const hora = (iso) => (iso ? new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }) : "");

export async function chamarIfood(supabase, acao, lojaId, extra = {}, fetchFn = (...a) => globalThis.fetch(...a)) {
  const { data } = (await supabase?.auth?.getSession?.()) || {};
  const token = data?.session?.access_token;
  if (!token) return { ok: false, erro: "Faça login novamente." };
  try {
    const r = await fetchFn("/api/ifood-webhook", {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
      body: JSON.stringify({ ...extra, acao, lojaId }),
    });
    return (await r.json()) || { ok: false, erro: "Resposta inválida do servidor." };
  } catch {
    return { ok: false, erro: "Sem conexão com o servidor." };
  }
}

const MENSAGENS_BAIXA = {
  ifood_forma_nao_configurada: "Escolha as formas de pagamento do iFood em Configurar antes de despachar.",
  forbidden: "Seu usuário não tem permissão de caixa para finalizar a venda.",
  ifood_pedido_cancelado: "Este pedido foi cancelado.",
  pedido_cancelado_nao_pode_ser_pago: "Este pedido foi cancelado na loja.",
  escolha_o_caixa: "Há mais de um caixa aberto. Escolha o caixa deste computador antes de despachar.",
  caixa_invalido: "O caixa escolhido não está mais aberto. Escolha outro.",
  venda_nao_pode_zerar: "O valor da venda ficou zerado: confira o pedido.",
};

/** Fecha a venda do iFood no caixa informado (migration 394). Banco sem a 394: repete sem o caixa. */
export async function baixarPedidoDoIfood(supabase, pedidoId, caixaId = null) {
  const args = { p_ifood_pedido_id: pedidoId };
  if (caixaId == null) return supabase.rpc("app_ifood_baixar", args);
  const r = await supabase.rpc("app_ifood_baixar", { ...args, p_caixa_id: caixaId });
  return funcaoAusente(r.error) ? supabase.rpc("app_ifood_baixar", args) : r;
}

export function mensagemDaBaixa(erro) {
  const texto = String(erro?.message || erro || "");
  const chave = Object.keys(MENSAGENS_BAIXA).find((k) => texto.includes(k));
  return chave ? MENSAGENS_BAIXA[chave] : "Não foi possível finalizar a venda. Tente de novo.";
}

export function agruparPorColuna(pedidos = []) {
  return COLUNAS.map((c) => {
    const lista = pedidos.filter((p) => c.status.includes(p.status));
    // Em aberto: o mais antigo primeiro (é o mais urgente). Finalizados: o mais recente primeiro.
    lista.sort((a, b) => (c.id === "finalizados" ? -1 : 1) * String(a.criado_em).localeCompare(String(b.criado_em)));
    return { ...c, pedidos: lista };
  });
}

/** Tempo que resta para aceitar, como "7:05". `urgente` nos últimos 2 minutos. */
export function prazoDeAceite(confirmarAte, agora = Date.now()) {
  if (!confirmarAte) return null;
  const s = Math.floor((new Date(confirmarAte).getTime() - agora) / 1000);
  if (s <= 0) return { texto: "prazo vencido", urgente: true };
  return { texto: `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`, urgente: s <= 120 };
}

export function rotuloEntrega(p) {
  if (p.tipo === "TAKEOUT") return "Retirada";
  if (p.tipo === "DINE_IN") return "Consumo no local";
  return p.entregue_por === "MERCHANT" ? "Entrega própria" : "Entregador iFood";
}

export function rotuloPagamento(p) {
  const total = brl(p.total_cliente || p.total);
  if (p.pagamento_tipo === "dinheiro") return `Cobrar ${total} em dinheiro${p.troco_para ? ` · troco para ${brl(p.troco_para)}` : ""}`;
  if (p.pagamento_tipo === "cartao") return `Cobrar ${total} no cartão`;
  return "Pago no iFood";
}

/** O pedido no formato que o app usa (para a venda e a nota). */
export function pedidoDoApp(p, lojaId) {
  return {
    id: p.pedido_id, lojaId, status: "delivered", paymentStatus: "paid", items: p.itens || [],
    table: p.tipo === "TAKEOUT" ? "Externo · Retirada" : p.tipo === "DINE_IN" ? "Externo · Consumo no local" : "Externo · Entrega",
    command: `IFOOD-${p.numero_ifood || p.id}`, customer: p.cliente, taxaEntrega: Number(p.taxa_entrega) || 0, origem: "ifood",
  };
}

/** Dados já conhecidos do cliente, para o formulário da nota não começar em branco. */
export function dadosDaNotaDoIfood(p, { entregaAtiva = false, marketplaces = [] } = {}) {
  const documento = String(p.documento || "");
  const e = p.endereco || {};
  const ifood = marketplaces.find((m) => /ifood/i.test(m?.nome || ""));
  return {
    documento, nome: p.cliente === "Cliente iFood" ? "" : p.cliente || "", fone: p.telefone || "",
    CEP: e.CEP || "", xLgr: e.xLgr || "", nro: e.nro || "", xCpl: e.xCpl || "", xBairro: e.xBairro || "", xMun: e.xMun || "", UF: e.UF || "", cMun: e.cMun || "",
    nfe: documento.length === 14,
    entrega: entregaAtiva && p.tipo === "DELIVERY",
    intermediador: ifood?.cnpj || "",
  };
}

export const SITUACAO_NO_FLUXO = {
  novo: { coluna: "novos", rotulo: "Novo" },
  aceito: { coluna: "preparo", rotulo: "Na cozinha" },
  preparando: { coluna: "preparo", rotulo: "Em preparo" },
  pronto: { coluna: "prontos", rotulo: "Pronto" },
};

/** O que cada tela mostra: o Caixa acompanha até despachar; a Central de Pedidos, só o que falta aceitar. */
export function pedidosDoFluxo(pedidos = [], modo = "caixa", busca = "") {
  const termo = String(busca || "").trim().toLowerCase().replace(/^#/, "");
  return pedidos
    .filter((p) => (modo === "pedidos" ? p.status === "novo" : SITUACAO_NO_FLUXO[p.status] || p.estorno_pendente))
    .filter((p) => !termo || `ifood ${p.numero_ifood || ""} ${p.cliente || ""}`.toLowerCase().includes(termo))
    // Novo primeiro (tem prazo para aceitar); depois, o mais antigo.
    .sort((a, b) => (b.status === "novo") - (a.status === "novo") || String(a.criado_em).localeCompare(String(b.criado_em)));
}

/** Finalizadora própria do iFood: só a integração lança nela (o operador não a escolhe numa venda comum). */
export const ehFormaIfood = (f) => f?.tipo === "ifood" || String(f?.nome || "").trim().toLowerCase() === "ifood";
export const semFormaIfood = (formas = []) => formas.filter((f) => !ehFormaIfood(f));
