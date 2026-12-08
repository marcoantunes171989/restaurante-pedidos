/**
 * Relatório de controle por canal: quanto cada canal representa nos pedidos
 * (quantidade, valor e %) no período, com o comparativo do período anterior.
 *
 * Funções puras sobre os pedidos já carregados (mesma base dos demais
 * relatórios). Os canais são mais detalhados que os 4 da Visão geral
 * (`canalDoPedido`): entrega, retirada e consumo no local do cardápio
 * externo aparecem separados.
 */
import { ehCancelado, ehPago, totalPedido, variacaoPct } from "./analiseVendas.js";

/** Canais na ordem fixa da tela (a ordem não muda com o período, para comparar de olho). */
export const CANAIS_CONTROLE = Object.freeze([
  { id: "entrega", rotulo: "Entrega (delivery)", descricao: "Cardápio externo com entrega" },
  { id: "whatsapp", rotulo: "WhatsApp", descricao: "Pedidos feitos na conversa do WhatsApp" },
  { id: "balcao", rotulo: "Balcão", descricao: "Venda direta no caixa (PDV)" },
  { id: "retirada", rotulo: "Retirada", descricao: "Cardápio externo para retirar na loja" },
  { id: "local", rotulo: "Externo · consumo no local", descricao: "Cardápio externo para comer na loja" },
  { id: "mesa", rotulo: "Mesa / QR Code", descricao: "Pedidos da mesa, do tablet e das comandas" },
  { id: "outros", rotulo: "Outros", descricao: "Pedidos sem canal identificado" },
]);

const POR_ID = new Map(CANAIS_CONTROLE.map((c) => [c.id, c]));

/** Canal detalhado de um pedido (id de CANAIS_CONTROLE). */
export function canalControle(o) {
  if (o?.origem === "whatsapp") return "whatsapp";
  const mesa = String(o?.table || "").trim();
  if (/^externo\s*·\s*entrega/i.test(mesa)) return "entrega";
  if (/^externo\s*·\s*retirada/i.test(mesa)) return "retirada";
  if (/^externo/i.test(mesa)) return "local";
  if (/^balc[aã]o/i.test(mesa)) return "balcao";
  if (/^mesa/i.test(mesa) || o?.command || mesa) return "mesa";
  return "outros";
}

export function rotuloCanal(id) {
  return POR_ID.get(id)?.rotulo || "Outros";
}

function vazio() {
  return { pedidos: 0, valor: 0, cancelados: 0, abertos: 0 };
}

/**
 * Soma por canal. "pedidos" e "valor" contam as vendas PAGAS (o mesmo
 * faturamento da Visão geral); cancelados e em aberto ficam à parte.
 */
export function somarPorCanal(lista = []) {
  const mapa = new Map(CANAIS_CONTROLE.map((c) => [c.id, vazio()]));
  for (const o of lista) {
    const linha = mapa.get(canalControle(o));
    if (ehCancelado(o)) linha.cancelados += 1;
    else if (ehPago(o)) { linha.pedidos += 1; linha.valor += totalPedido(o); }
    else linha.abertos += 1;
  }
  return mapa;
}

/**
 * Linhas da tabela: cada canal com quantidade, valor, % do total, ticket e a
 * variação contra o período anterior (null quando não há com o que comparar).
 */
export function controlePorCanal(atuais = [], anteriores = null) {
  const agora = somarPorCanal(atuais);
  const antes = anteriores ? somarPorCanal(anteriores) : null;
  const totalPedidos = [...agora.values()].reduce((s, l) => s + l.pedidos, 0);
  const totalValor = [...agora.values()].reduce((s, l) => s + l.valor, 0);
  const linhas = CANAIS_CONTROLE.map((c) => {
    const a = agora.get(c.id);
    const b = antes?.get(c.id) || null;
    return {
      id: c.id,
      rotulo: c.rotulo,
      descricao: c.descricao,
      pedidos: a.pedidos,
      valor: Math.round(a.valor * 100) / 100,
      cancelados: a.cancelados,
      abertos: a.abertos,
      pctPedidos: totalPedidos ? (a.pedidos / totalPedidos) * 100 : 0,
      pctValor: totalValor ? (a.valor / totalValor) * 100 : 0,
      ticket: a.pedidos ? a.valor / a.pedidos : null,
      anteriorPedidos: b ? b.pedidos : null,
      anteriorValor: b ? Math.round(b.valor * 100) / 100 : null,
      varPedidos: b ? variacaoPct(a.pedidos, b.pedidos) : null,
      varValor: b ? variacaoPct(a.valor, b.valor) : null,
    };
  });
  // Canal sem nenhum movimento nos dois períodos não ocupa linha ("Outros" vazio, por exemplo).
  const visiveis = linhas.filter((l) => l.pedidos || l.cancelados || l.abertos || l.anteriorPedidos);
  return { linhas: visiveis, totalPedidos, totalValor: Math.round(totalValor * 100) / 100 };
}

/** Totais gerais do período (para os indicadores do topo). */
export function totaisControle(lista = []) {
  let pedidos = 0, valor = 0, cancelados = 0, abertos = 0, valorCancelado = 0;
  for (const o of lista) {
    if (ehCancelado(o)) { cancelados += 1; valorCancelado += totalPedido(o); }
    else if (ehPago(o)) { pedidos += 1; valor += totalPedido(o); }
    else abertos += 1;
  }
  const feitos = pedidos + cancelados + abertos;
  return {
    pedidos, valor, cancelados, abertos, valorCancelado,
    ticket: pedidos ? valor / pedidos : null,
    pctCancelados: feitos ? (cancelados / feitos) * 100 : null,
  };
}

/** Formata % com uma casa quando é pequeno ("0,4%"), inteiro nos demais ("38%"). */
export function formatarPct(v) {
  if (v == null || !Number.isFinite(v)) return "—";
  if (v > 0 && v < 1) return `${v.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`;
  return `${Math.round(v)}%`;
}
